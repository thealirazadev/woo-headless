import { describe, expect, it } from 'vitest';
import { hasRemoteMatch } from 'next/dist/shared/lib/match-remote-pattern';
import { storeImagePatterns } from '@/lib/image-patterns';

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
