import Image, { type ImageProps } from 'next/image';
import type { ReactElement } from 'react';
import { isOptimizableImage } from '@/lib/image-patterns';

type StoreImageProps = Omit<ImageProps, 'src' | 'unoptimized'> & { src: string };

/**
 * next/image for product and cart images. A product image can live on any host the store
 * points at (an offloaded media bucket, another CDN); the optimizer refuses hosts outside
 * next.config's remotePatterns, so those are rendered unoptimized instead of broken. Allowed
 * hosts and local files keep the optimizer.
 */
export function StoreImage({ src, alt, ...props }: StoreImageProps): ReactElement {
  return <Image src={src} alt={alt} unoptimized={!isOptimizableImage(src)} {...props} />;
}
