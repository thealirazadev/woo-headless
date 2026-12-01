import type { NextConfig } from 'next';
import { storeImagePatterns } from './lib/image-patterns';

const nextConfig: NextConfig = {
  images: {
    // The store's own media host, plus Jetpack's image CDN only for the store's own files.
    remotePatterns: storeImagePatterns(process.env.WOOCOMMERCE_STORE_URL),
  },
};

export default nextConfig;
