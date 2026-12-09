import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasRemoteMatch } from 'next/dist/shared/lib/match-remote-pattern';
import {
  configuredImagePatterns,
  isOptimizableImage,
  storeImagePatterns,
} from '@/lib/image-patterns';

const patterns = storeImagePatterns('https://store.example.com');

function allowed(url: string): boolean {
  return hasRemoteMatch([], patterns, new URL(url));
}

describe('storeImagePatterns', () => {
  it('allows the store media host over https', () => {
    expect(allowed('https://store.example.com/wp-content/uploads/2026/01/mug.jpg')).toBe(true);
  });

  it('rejects plain http and other hosts', () => {
    expect(allowed('http://store.example.com/wp-content/uploads/mug.jpg')).toBe(false);
    expect(allowed('https://evil.example.net/mug.jpg')).toBe(false);
    expect(allowed('https://store.example.com.evil.net/mug.jpg')).toBe(false);
  });

  it("allows Jetpack's image CDN for the store's own files", () => {
    expect(allowed('https://i0.wp.com/store.example.com/wp-content/uploads/mug.jpg?ssl=1')).toBe(
      true,
    );
    expect(allowed('https://i3.wp.com/store.example.com/wp-content/uploads/mug.jpg')).toBe(true);
  });

  it("does not turn Jetpack's CDN into a proxy for other sites", () => {
    expect(allowed('https://i0.wp.com/evil.example.net/huge.png')).toBe(false);
    expect(allowed('https://i0.wp.com/store.example.com.evil.net/huge.png')).toBe(false);
    expect(allowed('https://evil.wp.com/anything.png')).toBe(false);
  });

  it('allows nothing when no store URL is configured', () => {
    expect(storeImagePatterns(undefined)).toEqual([]);
    expect(storeImagePatterns('')).toEqual([]);
  });
});

describe('isOptimizableImage', () => {
  it('optimizes local files and the allowed store hosts', () => {
    expect(isOptimizableImage('/placeholder-product.svg', patterns)).toBe(true);
    expect(isOptimizableImage('https://store.example.com/wp-content/uploads/mug.jpg', patterns)).toBe(
      true,
    );
    expect(
      isOptimizableImage('https://i0.wp.com/store.example.com/wp-content/uploads/mug.jpg', patterns),
    ).toBe(true);
  });

  it('leaves images from hosts outside the allowlist unoptimized', () => {
    expect(isOptimizableImage('https://cdn.othersite.net/mug.jpg', patterns)).toBe(false);
    expect(isOptimizableImage('http://store.example.com/wp-content/uploads/mug.jpg', patterns)).toBe(
      false,
    );
    expect(isOptimizableImage('https://i0.wp.com/othersite.net/mug.jpg', patterns)).toBe(false);
    expect(isOptimizableImage('//cdn.othersite.net/mug.jpg', patterns)).toBe(false);
  });

  it('leaves every remote image unoptimized when no store URL is configured', () => {
    expect(isOptimizableImage('https://store.example.com/mug.jpg', [])).toBe(false);
    expect(isOptimizableImage('/placeholder-product.svg', [])).toBe(true);
  });

  it('does not optimize a src it cannot parse', () => {
    expect(isOptimizableImage('not a url', patterns)).toBe(false);
    expect(isOptimizableImage('', patterns)).toBe(false);
  });
});

describe('configuredImagePatterns', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads the patterns next.config.ts inlines', () => {
    vi.stubEnv('STORE_IMAGE_PATTERNS', JSON.stringify(patterns));
    expect(configuredImagePatterns()).toEqual(patterns);
    expect(isOptimizableImage('https://store.example.com/wp-content/uploads/mug.jpg')).toBe(true);
    expect(isOptimizableImage('https://cdn.othersite.net/mug.jpg')).toBe(false);
  });

  it('falls back to no patterns when unset or malformed', () => {
    vi.stubEnv('STORE_IMAGE_PATTERNS', '');
    expect(configuredImagePatterns()).toEqual([]);
    vi.stubEnv('STORE_IMAGE_PATTERNS', '{not json');
    expect(configuredImagePatterns()).toEqual([]);
    vi.stubEnv('STORE_IMAGE_PATTERNS', '{"protocol":"https"}');
    expect(configuredImagePatterns()).toEqual([]);
  });
});
