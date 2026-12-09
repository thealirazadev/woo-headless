import { wooGet, WooCommerceError } from '@/lib/woocommerce/client';
import { mapProduct } from '@/lib/woocommerce/map';
import { getDisplayPrices, withDisplayPrices } from '@/lib/woocommerce/store-api';
import type { WcProduct } from '@/lib/woocommerce/types';
import type { Paginated, Product } from '@/lib/types';

const MAX_PER_PAGE = 24;
const DEFAULT_PER_PAGE = 12;

export interface GetProductsOptions {
  page?: number;
  perPage?: number;
  category?: number;
  search?: string;
}

/**
 * The wc/v3 products endpoint ignores the merchant's catalog visibility setting and has no
 * parameter to filter on it, so products marked "Hidden" (or "Search results only" when
 * browsing, "Shop only" when searching) would otherwise appear in listings. Hidden products
 * stay reachable by direct link, matching WooCommerce's own storefront.
 */
function isListed(raw: WcProduct, searching: boolean): boolean {
  const visibility = raw.catalog_visibility ?? 'visible';
  if (visibility === 'hidden') return false;
  return searching ? visibility !== 'catalog' : visibility !== 'search';
}

/**
 * wc/v3's `price` is the amount as entered, which leaves out tax when the store enters prices
 * without tax but displays them with it. The Store API gives the displayed amount; use it
 * where it answers, and keep the wc/v3 price where it does not.
 */
async function atDisplayPrices(products: Product[], fresh = false): Promise<Product[]> {
  if (products.length === 0) return products;
  const ids = products.map((product) => product.id);
  const display = fresh ? await getDisplayPrices(ids, { fresh: true }) : await getDisplayPrices(ids);
  return withDisplayPrices(products, display);
}

/**
 * Fetches a page of published products, mapped to the app's domain type. Products the
 * merchant has excluded from this kind of listing are dropped from the page, so a page can
 * hold fewer than `perPage` items; `total` and `totalPages` are the store's own counts.
 */
export async function getProducts(options: GetProductsOptions = {}): Promise<Paginated<Product>> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const perPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(options.perPage ?? DEFAULT_PER_PAGE)));

  const { data, total, totalPages } = await wooGet<WcProduct[]>('/products', {
    page,
    per_page: perPage,
    status: 'publish',
    category: options.category,
    search: options.search,
  });

  const searching = Boolean(options.search);
  return {
    items: await atDisplayPrices(data.filter((raw) => isListed(raw, searching)).map(mapProduct)),
    total,
    totalPages,
  };
}

/** Resolves a product by slug. Throws WooCommerceError(code: 'not_found') if no match. */
export async function getProductBySlug(slug: string): Promise<Product> {
  const { data } = await wooGet<WcProduct[]>('/products', { slug, status: 'publish' });
  const first = data[0];
  if (!first) {
    throw new WooCommerceError('Product not found', 404, 'not_found');
  }
  const [product] = await atDisplayPrices([mapProduct(first)]);
  return product as Product;
}

/** The most ids one cart refresh may ask for: the REST API's own `per_page` ceiling. */
export const MAX_PRODUCTS_BY_ID = 100;

/**
 * Current data for the published products with these ids, in one uncached request, for the
 * cart refresh. Ids the store does not return (deleted, unpublished, private) are simply
 * absent. Catalog visibility does not matter here: a hidden product can still be bought.
 */
export async function getProductsByIds(ids: number[]): Promise<Product[]> {
  if (ids.length === 0) return [];
  const wanted = new Set(ids);
  const { data } = await wooGet<WcProduct[]>(
    '/products',
    { include: ids.join(','), per_page: ids.length, status: 'publish' },
    { fresh: true },
  );
  return atDisplayPrices(data.filter((raw) => wanted.has(raw.id)).map(mapProduct), true);
}
