import type { Category, Product, StockStatus } from '@/lib/types';
import type { WcCategory, WcProduct } from '@/lib/woocommerce/types';
import { decodeEntities, sanitizeHtml } from '@/lib/format';

const PLACEHOLDER_IMAGE = { src: '/placeholder-product.svg', alt: '' };

const VALID_STOCK_STATUSES: StockStatus[] = ['instock', 'outofstock', 'onbackorder'];

function mapStockStatus(status: string | undefined): StockStatus {
  if (status && (VALID_STOCK_STATUSES as string[]).includes(status)) {
    return status as StockStatus;
  }
  return 'outofstock';
}

/**
 * The quantity WooCommerce will accept for one order: 1 for a product sold individually, the
 * stock on hand when stock is managed without backorders, otherwise no limit of its own.
 * Adding more through the checkout link is refused or silently cut by the store.
 */
function mapMaxQuantity(raw: WcProduct): number | null {
  if (raw.sold_individually) return 1;
  const stock = raw.stock_quantity;
  if (raw.manage_stock && !raw.backorders_allowed && typeof stock === 'number' && Number.isSafeInteger(stock) && stock >= 1) {
    return stock;
  }
  return null;
}

export function mapProduct(raw: WcProduct): Product {
  const name = decodeEntities(raw.name);
  const images = (raw.images ?? [])
    .filter((img) => Boolean(img.src))
    .map((img) => ({ src: img.src as string, alt: img.alt || name }));

  return {
    id: raw.id,
    slug: raw.slug,
    name,
    permalink: raw.permalink ?? '',
    type: raw.type ?? 'simple',
    priceHtml: sanitizeHtml(raw.price_html ?? ''),
    price: raw.price ?? '',
    regularPrice: raw.regular_price || raw.price || '',
    salePrice: raw.sale_price ? raw.sale_price : null,
    onSale: Boolean(raw.on_sale),
    description: sanitizeHtml(raw.description ?? ''),
    shortDescription: sanitizeHtml(raw.short_description ?? ''),
    images: images.length > 0 ? images : [PLACEHOLDER_IMAGE],
    stockStatus: mapStockStatus(raw.stock_status),
    purchasable: raw.purchasable ?? false,
    maxQuantity: mapMaxQuantity(raw),
    categories: (raw.categories ?? []).map((c) => ({ id: c.id, name: decodeEntities(c.name), slug: c.slug })),
  };
}

export function mapCategory(raw: WcCategory): Category {
  const name = decodeEntities(raw.name);
  return {
    id: raw.id,
    name,
    slug: raw.slug,
    count: raw.count ?? 0,
    image: raw.image?.src ? { src: raw.image.src, alt: raw.image.alt || name } : null,
    parent: raw.parent ?? 0,
  };
}
