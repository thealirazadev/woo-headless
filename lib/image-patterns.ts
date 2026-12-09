/**
 * Remote image patterns for next/image, derived from the store URL. Kept out of
 * next.config.ts so the allowlist can be unit-tested against Next's own matcher.
 *
 * Every pattern lets anyone ask this app's image optimizer (`/_next/image?url=...`) to
 * fetch, resize and serve that URL from our origin, so each one has to be as narrow as
 * the store's media needs.
 */

import { hasRemoteMatch } from 'next/dist/shared/lib/match-remote-pattern';

export interface StoreImagePattern {
  protocol: 'https';
  hostname: string;
  pathname?: string;
}

/**
 * Jetpack's image CDN (Photon) serves a site's media as `https://i0.wp.com/<site host>/<path>`.
 * The same hosts proxy images from any site on the internet, so they are only allowed under
 * the store's own host in the path, never as a bare `*.wp.com` wildcard.
 */
const PHOTON_HOSTS = ['i0.wp.com', 'i1.wp.com', 'i2.wp.com', 'i3.wp.com'];

/** Patterns for the store's own media host and its Jetpack CDN copies. Empty without a store URL. */
export function storeImagePatterns(storeUrl: string | undefined): StoreImagePattern[] {
  if (!storeUrl) return [];
  const hostname = new URL(storeUrl).hostname;
  return [
    { protocol: 'https', hostname },
    ...PHOTON_HOSTS.map((photonHost) => ({
      protocol: 'https' as const,
      hostname: photonHost,
      pathname: `/${hostname}/**`,
    })),
  ];
}

/**
 * The patterns next.config.ts hands to next/image, inlined into both bundles through its `env`
 * block so client components see the same list the optimizer enforces. Empty when unset.
 */
export function configuredImagePatterns(): StoreImagePattern[] {
  const raw = process.env.STORE_IMAGE_PATTERNS;
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoreImagePattern[]) : [];
  } catch {
    return [];
  }
}

/**
 * Whether next/image may send `src` through this app's optimizer. Local files and URLs matched
 * by the allowlist can; any other host would get a 400 from `/_next/image` and render as a
 * broken image, so those are shown unoptimized, straight from their own host. Uses Next's own
 * matcher so the answer is exactly what the optimizer will decide.
 */
export function isOptimizableImage(
  src: string,
  patterns: StoreImagePattern[] = configuredImagePatterns(),
): boolean {
  if (src.startsWith('/') && !src.startsWith('//')) return true;
  let url: URL;
  try {
    url = new URL(src.startsWith('//') ? `https:${src}` : src);
  } catch {
    return false;
  }
  return hasRemoteMatch([], patterns, url);
}
