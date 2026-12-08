/** Price/currency/string helpers shared across server and client components. */

export interface MoneyFormat {
  /** ISO 4217 code, e.g. "EUR". */
  currency: string;
  /** BCP 47 locale used for separators and symbol placement, e.g. "de-DE". */
  locale: string;
}

const DEFAULT_MONEY_FORMAT: MoneyFormat = { currency: 'USD', locale: 'en-US' };

const formatters = new Map<string, Intl.NumberFormat>();

function getFormatter({ currency, locale }: MoneyFormat): Intl.NumberFormat {
  const key = `${locale}|${currency}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: 'currency', currency });
    formatters.set(key, formatter);
  }
  return formatter;
}

/**
 * Validates a currency/locale pair, falling back field by field to USD / en-US. A typo in
 * deployment config should show prices in the wrong style, not take every page down.
 */
export function resolveMoneyFormat(currency?: string, locale?: string): MoneyFormat {
  const code = (currency ?? '').trim().toUpperCase();
  let resolvedLocale = DEFAULT_MONEY_FORMAT.locale;
  try {
    resolvedLocale = Intl.getCanonicalLocales((locale ?? '').trim() || resolvedLocale)[0] ?? resolvedLocale;
  } catch {
    // Malformed tag: keep the default.
  }

  const resolvedCurrency = /^[A-Z]{3}$/.test(code) ? code : DEFAULT_MONEY_FORMAT.currency;
  try {
    getFormatter({ currency: resolvedCurrency, locale: resolvedLocale });
    return { currency: resolvedCurrency, locale: resolvedLocale };
  } catch {
    return DEFAULT_MONEY_FORMAT;
  }
}

/**
 * The store's currency and locale from NEXT_PUBLIC_STORE_CURRENCY / NEXT_PUBLIC_STORE_LOCALE.
 * Both are public build-time values, so server and client renders format prices identically.
 */
export function getMoneyFormat(): MoneyFormat {
  return resolveMoneyFormat(process.env.NEXT_PUBLIC_STORE_CURRENCY, process.env.NEXT_PUBLIC_STORE_LOCALE);
}

/**
 * Formats a WooCommerce numeric price string in the store's currency. WooCommerce sends an
 * empty string for a product with no price; that formats as "" rather than as zero, so the
 * shopper never sees a made-up "$0.00". Non-numeric text is returned unchanged.
 */
export function formatPrice(value: string, format: MoneyFormat = getMoneyFormat()): string {
  if (value.trim() === '') return '';
  const amount = Number(value);
  if (Number.isNaN(amount)) return value;
  return getFormatter(format).format(amount);
}

const ALLOWED_TAGS = new Set([
  'a', 'b', 'strong', 'i', 'em', 'p', 'br', 'ul', 'ol', 'li', 'span', 'div', 'del', 'ins',
]);

/** Elements removed together with everything inside them, not just their tags. */
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'noscript', 'noembed', 'noframes',
  'template', 'textarea', 'title', 'xmp', 'plaintext', 'select',
]);

const VOID_TAGS = new Set(['br']);

/**
 * Only http(s), mailto, and same-site relative links are kept. Checking the
 * literal prefix (instead of blocking "javascript:") means entity-encoded or
 * whitespace-obfuscated schemes such as "&#106;avascript:" are rejected too.
 * "/\host" is rejected as well: browsers read it as the protocol-relative "//host".
 */
function isSafeHref(href: string): boolean {
  return /^(?:https?:\/\/|mailto:|\/(?![/\\])|#|\?)/i.test(href);
}

interface ParsedTag {
  name: string;
  closing: boolean;
  attrs: Map<string, string>;
  /** Index just past the tag's closing ">". */
  end: number;
}

const TAG_NAME = /[a-zA-Z][a-zA-Z0-9-]*/y;
const ATTR_NAME = /[^\s"'>/=]+/y;
const WHITESPACE = /[\s/]*/y;
const TEXT_RUN = /[^<>]+/y;

function matchAt(pattern: RegExp, input: string, index: number): string | null {
  pattern.lastIndex = index;
  const match = pattern.exec(input);
  return match ? match[0] : null;
}

/**
 * Parses the tag that starts at `start` (input[start] === "<"), honouring quoted
 * attribute values so a ">" inside quotes does not end the tag. Returns null when the
 * text at `start` is not a tag, or when the tag never closes before the end of input.
 */
function parseTag(input: string, start: number): ParsedTag | null {
  let i = start + 1;
  const closing = input[i] === '/';
  if (closing) i += 1;

  const name = matchAt(TAG_NAME, input, i);
  if (!name) return null;
  i += name.length;

  const attrs = new Map<string, string>();
  while (i < input.length) {
    i += matchAt(WHITESPACE, input, i)?.length ?? 0;
    if (i >= input.length) return null;
    if (input[i] === '>') {
      return { name: name.toLowerCase(), closing, attrs, end: i + 1 };
    }

    const attrName = matchAt(ATTR_NAME, input, i) ?? input[i]!;
    i += attrName.length;
    i += matchAt(/\s*/y, input, i)?.length ?? 0;

    let value = '';
    if (input[i] === '=') {
      i += 1;
      i += matchAt(/\s*/y, input, i)?.length ?? 0;
      const quote = input[i];
      if (quote === '"' || quote === "'") {
        const close = input.indexOf(quote, i + 1);
        if (close === -1) return null;
        value = input.slice(i + 1, close);
        i = close + 1;
      } else {
        const unquoted = matchAt(/[^\s>]*/y, input, i) ?? '';
        value = unquoted;
        i += unquoted.length;
      }
    }

    const key = attrName.toLowerCase();
    if (!attrs.has(key)) attrs.set(key, value);
  }
  return null;
}

/** Index just past the "</name ...>" that closes a dropped element, or the end of input. */
function skipElementContent(input: string, from: number, name: string): number {
  const closer = new RegExp(`</${name}(?=[\\s/>])`, 'gi');
  closer.lastIndex = from;
  const match = closer.exec(input);
  if (!match) return input.length;
  const close = input.indexOf('>', match.index);
  return close === -1 ? input.length : close + 1;
}

/**
 * Closing tags are emitted only for elements this sanitizer opened, innermost first. The
 * output is placed inside the page's own markup (server-rendered via
 * dangerouslySetInnerHTML), so a stray `</div>` would close the page's container and an
 * unclosed `<a>` would turn the rest of the page into a link.
 */
function renderClosingTag(name: string, open: string[]): string {
  if (VOID_TAGS.has(name)) return '';
  const at = open.lastIndexOf(name);
  if (at === -1) return '';
  return open
    .splice(at)
    .reverse()
    .map((openName) => `</${openName}>`)
    .join('');
}

function renderTag(tag: ParsedTag, open: string[]): string {
  if (tag.closing) return renderClosingTag(tag.name, open);
  if (!VOID_TAGS.has(tag.name)) open.push(tag.name);
  if (tag.name !== 'a') return `<${tag.name}>`;

  const href = (tag.attrs.get('href') ?? '').trim();
  if (!href || !isSafeHref(href)) return '<a>';
  const escaped = href.replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<a href="${escaped}" rel="noopener noreferrer">`;
}

/**
 * Allowlist-based HTML sanitizer for WooCommerce-supplied fields (description,
 * short_description, price_html). It walks the input once, parsing each tag with
 * quote-aware attribute handling:
 *
 * - tags in ALLOWED_TAGS are re-emitted from scratch, with no attributes except a safe
 *   `href` on links (plus rel="noopener noreferrer");
 * - script/style/iframe and similar elements are dropped with their contents;
 * - every other tag, comment, doctype and processing instruction is dropped;
 * - any "<" or ">" that is not part of a complete tag is escaped as text;
 * - closing tags with no open element are dropped and elements left open are closed at
 *   the end, so the fragment cannot close or swallow the markup around it.
 *
 * The last rule matters: an unterminated fragment such as `<img src=x onerror=...`
 * at the end of a description would otherwise be completed by the next ">" in the
 * page markup and run as a real element. It is still not a full HTML parser, which
 * would have meant a new dependency, but its output only ever contains tags it wrote.
 */
export function sanitizeHtml(html: string): string {
  if (!html) return '';

  let out = '';
  let i = 0;
  const open: string[] = [];
  while (i < html.length) {
    const ch = html[i];

    if (ch === '>') {
      out += '&gt;';
      i += 1;
      continue;
    }
    if (ch !== '<') {
      const text = matchAt(TEXT_RUN, html, i) ?? html.charAt(i);
      out += text;
      i += text.length;
      continue;
    }

    if (html.startsWith('<!--', i)) {
      const close = html.indexOf('-->', i + 4);
      i = close === -1 ? html.length : close + 3;
      continue;
    }
    if (html[i + 1] === '!' || html[i + 1] === '?') {
      const close = html.indexOf('>', i);
      i = close === -1 ? html.length : close + 1;
      continue;
    }

    const tag = parseTag(html, i);
    if (!tag) {
      // Either text such as "5 < 6", or a tag that never closes: keep it as inert text.
      out += '&lt;';
      i += 1;
      continue;
    }

    i = tag.end;
    if (DROP_WITH_CONTENT.has(tag.name)) {
      if (!tag.closing) i = skipElementContent(html, i, tag.name);
      continue;
    }
    if (ALLOWED_TAGS.has(tag.name)) out += renderTag(tag, open);
  }

  return out + open.reverse().map((name) => `</${name}>`).join('');
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
};

/**
 * Decodes HTML entities in plain-text fields. WordPress stores term and product names
 * entity-encoded ("Caf&eacute; &amp; Bar" comes back as "Café &amp; Bar"), and React
 * escapes text again, so the shopper would see the raw entity. The result is rendered as
 * text, never as HTML.
 */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const code =
        entity[1] === 'x' || entity[1] === 'X'
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}
