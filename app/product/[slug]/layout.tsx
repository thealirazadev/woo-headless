import { notFound } from 'next/navigation';
import type { ReactElement, ReactNode } from 'react';
import { getProductBySlug } from '@/lib/woocommerce/products';
import { WooCommerceError } from '@/lib/woocommerce/client';
import { normalizeSlug } from '@/lib/slug';

interface ProductLayoutProps {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}

/**
 * Resolves the product before this segment's loading.tsx boundary starts streaming,
 * so an unknown or malformed slug answers with a real 404 status instead of a 200
 * that only renders the not-found page. Exporting an empty generateStaticParams from
 * the page was not enough: Next still streams the loading skeleton first. The page and
 * generateMetadata repeat the lookup, which fetch deduplication and the 60-second data
 * cache in lib/woocommerce/client.ts answer without another request.
 */
export default async function ProductLayout({
  children,
  params,
}: ProductLayoutProps): Promise<ReactElement> {
  // Same normalization as the page, so every spelling the page accepts (`Café`,
  // `CAF%C3%A9`) resolves here too instead of answering 404.
  const slug = normalizeSlug((await params).slug);
  if (!slug) notFound();

  try {
    await getProductBySlug(slug);
  } catch (err) {
    if (err instanceof WooCommerceError && err.code === 'not_found') notFound();
    throw err;
  }

  return <>{children}</>;
}
