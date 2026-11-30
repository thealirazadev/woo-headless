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

/**
 * Only http(s), mailto, and same-site relative links are kept. Checking the
 * literal prefix (instead of blocking "javascript:") means entity-encoded or
 * whitespace-obfuscated schemes such as "&#106;avascript:" are rejected too.
 */
function isSafeHref(href: string): boolean {
  return /^(?:https?:\/\/|mailto:|\/(?!\/)|#|\?)/i.test(href);
}

/**
 * Minimal allowlist-based HTML sanitizer for WooCommerce-supplied fields
 * (description, short_description, price_html). Strips script/style/iframe
 * and any other tag not in ALLOWED_TAGS, plus event-handler attributes and
 * javascript: URLs. This is deliberately conservative rather than a full
 * HTML parser: it is enough to guarantee no script execution from store
 * content without adding an external dependency.
 */
export function sanitizeHtml(html: string): string {
  if (!html) return '';

  let out = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|embed|link|meta)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|link|meta)[^>]*\/?>/gi, '');

  out = out.replace(/<\/?([a-zA-Z0-9]+)([^>]*)>/g, (match, tagName: string, attrs: string) => {
    const tag = tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    const isClosing = match.startsWith('</');
    if (isClosing) return `</${tag}>`;

    let safeAttrs = '';
    if (tag === 'a') {
      const hrefMatch = /href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'/i.exec(attrs);
      const href = hrefMatch ? hrefMatch[1] ?? hrefMatch[2] ?? '' : '';
      if (isSafeHref(href.trim())) {
        safeAttrs = ` href="${href.replace(/"/g, '&quot;')}" rel="noopener noreferrer"`;
      }
    }
    return `<${tag}${safeAttrs}>`;
  });

  return out;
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
