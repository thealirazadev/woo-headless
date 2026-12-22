import type { NextConfig } from 'next';
import { storeImagePatterns } from './lib/image-patterns';
import { securityHeaders } from './lib/security-headers';

// The store's own media host, plus Jetpack's image CDN only for the store's own files.
const imagePatterns = storeImagePatterns(process.env.WOOCOMMERCE_STORE_URL);

const nextConfig: NextConfig = {
  // Inlined into both bundles so StoreImage can tell which hosts the optimizer accepts.
  env: { STORE_IMAGE_PATTERNS: JSON.stringify(imagePatterns) },
  images: {
    remotePatterns: imagePatterns,
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
