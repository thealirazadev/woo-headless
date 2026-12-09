import { getServerEnv } from '@/lib/env';
import { logger, redactUrl } from '@/lib/logger';

/** Per-attempt timeout. */
const TIMEOUT_MS = 8000;
/** One retry at most (see docs/api-contracts.md, "Rate limits"). */
const MAX_ATTEMPTS = 2;
/** Base delay before the retry; the actual delay is jittered between half and all of it. */
const RETRY_BASE_DELAY_MS = 300;
/** A Retry-After longer than this is not worth holding the page render for: fail fast instead. */
const MAX_RETRY_AFTER_MS = 2000;

export type WooCommerceErrorCode =
  | 'timeout'
  | 'network'
  | 'misconfiguration'
  | 'not_found'
  | 'retryable'
  | 'invalid_response'
  | 'unknown';

export class WooCommerceError extends Error {
  status: number | null;
  code: WooCommerceErrorCode;

  constructor(message: string, status: number | null, code: WooCommerceErrorCode) {
    super(message);
    this.name = 'WooCommerceError';
    this.status = status;
    this.code = code;
  }
}

interface RequestResult<T> {
  data: T;
  total: number;
  totalPages: number;
}

type QueryParams = Record<string, string | number | boolean | undefined>;

/** The outcome of one attempt: a result, or an error plus whether a retry may help. */
type AttemptOutcome<T> =
  | { ok: true; result: RequestResult<T> }
  | { ok: false; error: WooCommerceError; retry: boolean; retryAfterMs: number | null };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Reads a non-negative integer pagination header; anything else counts as 0. */
function readCountHeader(response: Response, name: string): number {
  const value = Number(response.headers.get(name) ?? 0);
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/**
 * Parses a Retry-After header (delta-seconds or an HTTP date) into milliseconds.
 * Returns null when the header is missing or unparseable.
 */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return null;
  return Math.max(0, date - now);
}

/**
 * Delay before retry number `attempt` (1-based): exponential backoff with jitter, or the
 * server's Retry-After when it sent one. Returns null when the server asked us to wait
 * longer than MAX_RETRY_AFTER_MS.
 */
export function retryDelayMs(
  attempt: number,
  retryAfterMs: number | null,
  random: () => number = Math.random,
): number | null {
  if (retryAfterMs !== null) {
    return retryAfterMs <= MAX_RETRY_AFTER_MS ? retryAfterMs : null;
  }
  const ceiling = RETRY_BASE_DELAY_MS * 2 ** (attempt - 1);
  return Math.round(ceiling / 2 + random() * (ceiling / 2));
}

function buildUrl(storeUrl: string, path: string, params: QueryParams): URL {
  const url = new URL(`${storeUrl}/wp-json/wc/v3${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

export interface WooGetOptions {
  /**
   * Skip the 60-second fetch cache and ask the store directly. For checks that must see the
   * current price and stock (the cart refresh), never for catalog pages.
   */
  fresh?: boolean;
}

async function attemptOnce<T>(
  url: URL,
  auth: string,
  loggablePath: string,
  fresh: boolean,
): Promise<AttemptOutcome<T>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const startedAt = Date.now();

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Basic ${auth}` },
      signal: controller.signal,
      ...(fresh ? { cache: 'no-store' as const } : { next: { revalidate: 60 } }),
    });
  } catch (err) {
    clearTimeout(timeout);
    const durationMs = Date.now() - startedAt;
    if (err instanceof Error && err.name === 'AbortError') {
      logger.error({ event: 'woocommerce_request', code: 'timeout', durationMs, path: loggablePath });
      // A timed-out attempt has already used its whole budget; retrying would double the
      // worst-case page latency, so a timeout is reported straight away.
      return {
        ok: false,
        error: new WooCommerceError('Request to WooCommerce timed out', null, 'timeout'),
        retry: false,
        retryAfterMs: null,
      };
    }
    logger.error({
      event: 'woocommerce_request',
      code: 'network',
      durationMs,
      path: loggablePath,
      message: err instanceof Error ? err.message : 'unknown network error',
    });
    return {
      ok: false,
      error: new WooCommerceError('Could not reach WooCommerce', null, 'network'),
      retry: true,
      retryAfterMs: null,
    };
  }

  try {
    const durationMs = (): number => Date.now() - startedAt;

    if (response.status === 401 || response.status === 403) {
      logger.error({
        event: 'woocommerce_request',
        code: 'misconfiguration',
        status: response.status,
        durationMs: durationMs(),
        path: loggablePath,
      });
      return {
        ok: false,
        error: new WooCommerceError(
          'WooCommerce rejected the request credentials',
          response.status,
          'misconfiguration',
        ),
        retry: false,
        retryAfterMs: null,
      };
    }

    if (response.status === 404) {
      logger.warn({ event: 'woocommerce_request', status: 404, durationMs: durationMs(), path: loggablePath });
      return {
        ok: false,
        error: new WooCommerceError('Resource not found', 404, 'not_found'),
        retry: false,
        retryAfterMs: null,
      };
    }

    if (response.status === 429 || response.status >= 500) {
      logger.warn({
        event: 'woocommerce_request',
        code: 'retryable',
        status: response.status,
        durationMs: durationMs(),
        path: loggablePath,
      });
      return {
        ok: false,
        error: new WooCommerceError('WooCommerce is temporarily unavailable', response.status, 'retryable'),
        // 501 Not Implemented will not change on a second try.
        retry: response.status !== 501,
        retryAfterMs: parseRetryAfter(response.headers.get('Retry-After')),
      };
    }

    if (!response.ok) {
      logger.error({
        event: 'woocommerce_request',
        code: 'unknown',
        status: response.status,
        durationMs: durationMs(),
        path: loggablePath,
      });
      return {
        ok: false,
        error: new WooCommerceError('Unexpected WooCommerce response', response.status, 'unknown'),
        retry: false,
        retryAfterMs: null,
      };
    }

    let data: T;
    try {
      // The body is read while the timeout is still armed, so a stalled body aborts too.
      data = (await response.json()) as T;
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      logger.error({
        event: 'woocommerce_request',
        code: aborted ? 'timeout' : 'invalid_response',
        status: response.status,
        durationMs: durationMs(),
        path: loggablePath,
      });
      return {
        ok: false,
        error: aborted
          ? new WooCommerceError('Request to WooCommerce timed out', null, 'timeout')
          : // Usually an HTML page (maintenance mode, a security plugin's challenge) served with 200.
            new WooCommerceError('WooCommerce returned a response that is not JSON', response.status, 'invalid_response'),
        retry: false,
        retryAfterMs: null,
      };
    }

    logger.info({ event: 'woocommerce_request', status: response.status, durationMs: durationMs(), path: loggablePath });
    return {
      ok: true,
      result: {
        data,
        total: readCountHeader(response, 'X-WP-Total'),
        totalPages: readCountHeader(response, 'X-WP-TotalPages'),
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Performs an authenticated GET against the WooCommerce REST API (wc/v3).
 * Server-only: reads the consumer key/secret via lib/env.ts and sends them
 * as a Basic auth header so they are never written into a loggable URL.
 *
 * A network error, 429 or 5xx is retried once after a short jittered backoff, or
 * after the server's Retry-After when that is short enough. Timeouts, auth failures,
 * 404s and malformed bodies are not retried.
 */
export async function wooGet<T>(
  path: string,
  params: QueryParams = {},
  options: WooGetOptions = {},
): Promise<RequestResult<T>> {
  const { storeUrl, consumerKey, consumerSecret } = getServerEnv();
  const url = buildUrl(storeUrl, path, params);
  const auth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');
  const loggablePath = redactUrl(url.toString());

  for (let attempt = 1; ; attempt += 1) {
    const outcome = await attemptOnce<T>(url, auth, loggablePath, options.fresh ?? false);
    if (outcome.ok) return outcome.result;

    const delayMs =
      outcome.retry && attempt < MAX_ATTEMPTS ? retryDelayMs(attempt, outcome.retryAfterMs) : null;
    if (delayMs === null) throw outcome.error;

    logger.warn({
      event: 'woocommerce_retry',
      code: outcome.error.code,
      status: outcome.error.status ?? undefined,
      attempt: attempt + 1,
      delayMs,
      path: loggablePath,
    });
    await sleep(delayMs);
  }
}
