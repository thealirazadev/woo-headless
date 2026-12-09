import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ENV = {
  WOOCOMMERCE_STORE_URL: 'https://store.example.com',
  WOOCOMMERCE_CONSUMER_KEY: 'ck_test',
  WOOCOMMERCE_CONSUMER_SECRET: 'cs_test',
};

function headers(map: Record<string, string>) {
  return { get: (key: string) => map[key] ?? null };
}

describe('wooGet', () => {
  beforeEach(() => {
    Object.assign(process.env, ENV);
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns data with pagination headers on success', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: headers({ 'X-WP-Total': '2', 'X-WP-TotalPages': '1' }),
      json: async () => [{ id: 1 }, { id: 2 }],
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    const result = await wooGet('/products');
    expect(result.total).toBe(2);
    expect(result.totalPages).toBe(1);
    expect(result.data).toHaveLength(2);
  });

  it('never sends the consumer key/secret in the request URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: headers({}),
      json: async () => [],
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await wooGet('/products');

    const [calledUrl, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(calledUrl.toString()).not.toContain('ck_test');
    expect(calledUrl.toString()).not.toContain('cs_test');
    expect((init.headers as Record<string, string>).Authorization).toContain('Basic ');
  });

  it('maps a fetch abort to a timeout WooCommerceError', async () => {
    const fetchMock = vi.fn().mockImplementation(() => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      return Promise.reject(err);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet, WooCommerceError } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products')).rejects.toMatchObject({
      code: 'timeout',
    } satisfies Partial<InstanceType<typeof WooCommerceError>>);
  });

  it('maps 401 to a misconfiguration error without leaking detail', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: headers({}),
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products')).rejects.toMatchObject({ code: 'misconfiguration', status: 401 });
  });

  it('maps 404 to a not_found error', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      headers: headers({}),
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products/999')).rejects.toMatchObject({ code: 'not_found', status: 404 });
  });

  it('maps 429 and 5xx to a retryable error', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      headers: headers({}),
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products')).rejects.toMatchObject({ code: 'retryable', status: 503 });
  });

  it('does not log the consumer secret when a request fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      headers: headers({}),
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products')).rejects.toBeTruthy();

    const loggedText = [...errorSpy.mock.calls, ...warnSpy.mock.calls]
      .map((args) => JSON.stringify(args))
      .join(' ');
    expect(loggedText).not.toContain('cs_test');
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('retries a 503 once and returns the second response', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, headers: headers({}), json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: headers({ 'X-WP-Total': '1', 'X-WP-TotalPages': '1' }),
        json: async () => [{ id: 7 }],
      });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    const result = await wooGet('/products');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.data).toEqual([{ id: 7 }]);
  });

  it('gives up after one retry', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: false, status: 502, headers: headers({}), json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products')).rejects.toMatchObject({ code: 'retryable', status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries a network error once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce({ ok: true, status: 200, headers: headers({}), json: async () => [] });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products')).resolves.toMatchObject({ data: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('waits for a short Retry-After before retrying a 429', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          headers: headers({ 'Retry-After': '1' }),
          json: async () => ({}),
        })
        .mockResolvedValueOnce({ ok: true, status: 200, headers: headers({}), json: async () => [] });
      vi.stubGlobal('fetch', fetchMock);

      const { wooGet } = await import('@/lib/woocommerce/client');
      const pending = wooGet('/products');
      await vi.advanceTimersByTimeAsync(999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toMatchObject({ data: [] });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('fails fast when Retry-After asks for a long wait', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: headers({ 'Retry-After': '120' }),
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products')).rejects.toMatchObject({ code: 'retryable', status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a timeout', () => Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))],
    ['a 401', () => Promise.resolve({ ok: false, status: 401, headers: headers({}), json: async () => ({}) })],
    ['a 404', () => Promise.resolve({ ok: false, status: 404, headers: headers({}), json: async () => ({}) })],
    ['a 501', () => Promise.resolve({ ok: false, status: 501, headers: headers({}), json: async () => ({}) })],
  ])('does not retry %s', async (_label, respond) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn().mockImplementation(respond);
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products')).rejects.toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps a 200 with a non-JSON body to invalid_response', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: headers({}),
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON at position 0');
      },
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products')).rejects.toMatchObject({ code: 'invalid_response', status: 200 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('treats malformed pagination headers as zero', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: headers({ 'X-WP-Total': 'lots', 'X-WP-TotalPages': '-3' }),
      json: async () => [],
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await expect(wooGet('/products')).resolves.toMatchObject({ total: 0, totalPages: 0 });
  });

  it('caches catalog reads for 60 seconds and skips the cache when asked for fresh data', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: headers({}),
      json: async () => [],
    });
    vi.stubGlobal('fetch', fetchMock);

    const { wooGet } = await import('@/lib/woocommerce/client');
    await wooGet('/products');
    await wooGet('/products', {}, { fresh: true });

    const cached = fetchMock.mock.calls[0]?.[1] as RequestInit & { next?: unknown };
    const fresh = fetchMock.mock.calls[1]?.[1] as RequestInit & { next?: unknown };
    expect(cached.next).toEqual({ revalidate: 60 });
    expect(cached.cache).toBeUndefined();
    expect(fresh.cache).toBe('no-store');
    expect(fresh.next).toBeUndefined();
  });
});

describe('retry timing', () => {
  it('parses Retry-After as seconds or an HTTP date', async () => {
    const { parseRetryAfter } = await import('@/lib/woocommerce/client');
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('2', now)).toBe(2000);
    expect(parseRetryAfter('Thu, 01 Jan 2026 00:00:01 GMT', now)).toBe(1000);
    expect(parseRetryAfter('Wed, 31 Dec 2025 23:59:00 GMT', now)).toBe(0);
    expect(parseRetryAfter('soon', now)).toBeNull();
  });

  it('jitters the backoff between half and all of the ceiling', async () => {
    const { retryDelayMs } = await import('@/lib/woocommerce/client');
    expect(retryDelayMs(1, null, () => 0)).toBe(150);
    expect(retryDelayMs(1, null, () => 1)).toBe(300);
    expect(retryDelayMs(2, null, () => 1)).toBe(600);
  });

  it('honours a short Retry-After and refuses a long one', async () => {
    const { retryDelayMs } = await import('@/lib/woocommerce/client');
    expect(retryDelayMs(1, 1500)).toBe(1500);
    expect(retryDelayMs(1, 30_000)).toBeNull();
  });

});
