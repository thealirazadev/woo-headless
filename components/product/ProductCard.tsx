import Link from 'next/link';
import type { ReactElement } from 'react';
import type { Product } from '@/lib/types';
import { Price } from '@/components/ui/Price';
import { AddToCartButton } from '@/components/product/AddToCartButton';
import { StoreImage } from '@/components/ui/StoreImage';

interface ProductCardProps {
  product: Product;
}

/**
 * Server-renderable catalog card: image/name/price link to the product detail page;
 * the add-to-cart control is a separate focusable button, not nested inside that link.
 */
export function ProductCard({ product }: ProductCardProps): ReactElement {
  const image = product.images[0] ?? {
    src: '/placeholder-product.svg',
    alt: product.name,
  };
  const outOfStock = product.stockStatus === 'outofstock';

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-md border border-border bg-surface shadow-sm transition-shadow hover:shadow-md">
      <Link
        href={`/product/${product.slug}`}
        className="group flex flex-1 flex-col focus-visible:outline focus-visible:outline-2
          focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        <div className="relative aspect-square w-full overflow-hidden bg-surface-2">
          <StoreImage
            src={image.src}
            alt={image.alt}
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className={`object-cover transition-transform duration-150 motion-safe:group-hover:scale-[1.02] ${
              outOfStock ? 'opacity-70' : ''
            }`}
          />
          {outOfStock ? (
            <span className="absolute left-2 top-2 rounded-sm bg-danger px-2 py-0.5 text-xs font-semibold text-accent-fg">
              Out of stock
            </span>
          ) : null}
        </div>
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h3 className="line-clamp-2 text-base font-semibold text-fg">{product.name}</h3>
          <Price
            price={product.price}
            regularPrice={product.regularPrice}
            onSale={product.onSale}
            from={product.type === 'variable'}
          />
        </div>
      </Link>
      <div className="px-4 pb-4">
        <AddToCartButton
          productId={product.id}
          slug={product.slug}
          name={product.name}
          price={product.price}
          image={image}
          disabled={outOfStock}
          purchasable={product.purchasable}
          maxQuantity={product.maxQuantity}
          optionsUrl={
            product.type !== 'simple' && product.permalink ? product.permalink : undefined
          }
        />
      </div>
    </div>
  );
}
