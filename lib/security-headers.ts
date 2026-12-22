/**
 * Response headers sent with every page (next.config.ts). The storefront is never meant to
 * be shown inside another site's frame, where an invisible overlay could steer a shopper's
 * clicks on "Add to cart" or "Checkout". The rest stop MIME sniffing and keep full URLs
 * (which can carry search terms) out of the Referer sent to other sites.
 */
export const securityHeaders: { key: string; value: string }[] = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
];
