import { describe, expect, it } from 'vitest';
import nextConfig from '@/next.config';

async function sentHeaders(): Promise<Record<string, string>> {
  const rules = (await nextConfig.headers?.()) ?? [];
  const everyPage = rules.find((rule) => rule.source === '/:path*');
  return Object.fromEntries(
    (everyPage?.headers ?? []).map(({ key, value }) => [key, value]),
  );
}

describe('security headers', () => {
  it('refuse to let another site frame the storefront', async () => {
    const headers = await sentHeaders();
    expect(headers['Content-Security-Policy']).toBe("frame-ancestors 'none'");
    expect(headers['X-Frame-Options']).toBe('DENY');
  });

  it('stop MIME sniffing and trim the referrer sent to other sites', async () => {
    const headers = await sentHeaders();
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
  });

  it('do not advertise the framework', () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
