/**
 * WordPress slugs (`sanitize_title`) are lowercase ASCII letters, digits, underscores and
 * hyphens, plus percent-encoded UTF-8 bytes for any non-ASCII character: a product called
 * "Café" gets the slug `caf%c3%a9`, and an Arabic or Cyrillic name is all octets. Only bytes
 * 0x80-0xFF are ever encoded, so "%2f", "%20" or "%00" can never be part of a real slug.
 */
const SLUG_UNIT = '(?:[a-z0-9_]|%[89a-f][0-9a-f])+';
const CANONICAL_SLUG = new RegExp(`^${SLUG_UNIT}(?:-${SLUG_UNIT})*$`);

/** WordPress stores post_name and term slugs in at most 200 characters. */
const MAX_SLUG_LENGTH = 200;

/**
 * Turns a route param into the slug WordPress stores, or null when it cannot be one.
 *
 * The param may arrive percent-encoded (`caf%C3%A9`, `caf%c3%a9`) or already decoded
 * (`café`), depending on how the link was written and how the framework hands it over.
 * Both are decoded, lowercased the way `sanitize_title` lowercases, and re-encoded with
 * lowercase hex, so every spelling of the same slug reaches the API in the stored form.
 */
export function normalizeSlug(value: string): string | null {
  if (!value || value.length > MAX_SLUG_LENGTH * 3) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null; // Malformed escape or invalid UTF-8.
  }

  const canonical = encodeURIComponent(decoded.toLowerCase()).replace(/%[0-9A-F]{2}/g, (octet) =>
    octet.toLowerCase(),
  );
  if (canonical.length > MAX_SLUG_LENGTH || !CANONICAL_SLUG.test(canonical)) return null;
  return canonical;
}

/** True when the value is already a slug in the exact form WordPress stores. */
export function isValidSlug(value: string): boolean {
  return normalizeSlug(value) === value;
}
