import { getServerEnv } from '@/lib/env';
import { logger } from '@/lib/logger';
import type { Product } from '@/lib/types';

/** Same budget as a wc/v3 request; this read is optional, so it is never retried. */
const TIMEOUT_MS = 8000;

/** The prices a product is shown at in the store, as decimal strings like wc/v3 prices. */
export interface DisplayPrices {
  price: string;
  regularPrice: string;
  salePrice: string;
}

interface StoreApiPrices {
  price?: unknown;
  regular_price?: unknown;
  sale_price?: unknown;
  currency_minor_unit?: unknown;
}

/**
 * A Store API amount ("1105" with 2 minor units) as a decimal string ("11.05"). String
 * arithmetic, so large amounts keep every digit. Null for anything that is not a whole,
 * non-negative number of minor units.
 */
export function fromMinorUnits(amount: string, minorUnit: number): string | null {
  if (typeof amount !== 'string' || !/^\d+$/.test(amount)) return null;
  if (!Number.isSafeInteger(minorUnit) || minorUnit < 0 || minorUnit > 10) return null;
  if (minorUnit === 0) return amount;
  const padded = amount.padStart(minorUnit + 1, '0');
  return `${padded.slice(0, -minorUnit)}.${padded.slice(-minorUnit)}`;
}

function toDisplayPrices(prices: StoreApiPrices | undefined): DisplayPrices | null {
  if (!prices || typeof prices.currency_minor_unit !== 'number') return null;
  const unit = prices.currency_minor_unit;
  const price = fromMinorUnits(prices.price as string, unit);
  const regularPrice = fromMinorUnits(prices.regular_price as string, unit);
  const salePrice = fromMinorUnits(prices.sale_price as string, unit);
  if (price === null || regularPrice === null || salePrice === null) return null;
  return { price, regularPrice, salePrice };
}

/**
 * The prices the store shows shoppers for these products, read from the public Store API
 * (`/wp-json/wc/store/v1/products`). Unlike wc/v3's `price`, which is the amount as entered,
 * these follow the "Display prices in the shop" tax setting, so a store that enters prices
 * without tax but shows them with tax gets the taxed amount here.
 *
 * The Store API needs no credentials and none are sent. It is optional: when it is switched
 * off, blocked, slow or answers something unexpected, the map is empty (or misses products)
 * and callers keep the wc/v3 prices.
 */
export async function getDisplayPrices(
  ids: number[],
  options: { fresh?: boolean } = {},
): Promise<Map<number, DisplayPrices>> {
  const result = new Map<number, DisplayPrices>();
  if (ids.length === 0) return result;

  const { storeUrl } = getServerEnv();
  const url = new URL(`${storeUrl}/wp-json/wc/store/v1/products`);
  url.searchParams.set('include', ids.join(','));
  url.searchParams.set('per_page', String(ids.length));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      ...(options.fresh ? { cache: 'no-store' as const } : { next: { revalidate: 60 } }),
    });
    if (!response.ok) {
      logger.warn({ event: 'store_api_request', status: response.status, path: url.pathname });
      return result;
    }
    const body: unknown = await response.json();
    if (!Array.isArray(body)) {
      logger.warn({ event: 'store_api_request', code: 'invalid_response', path: url.pathname });
      return result;
    }
    for (const item of body as Array<{ id?: unknown; prices?: StoreApiPrices } | null>) {
      if (!item || typeof item.id !== 'number') continue;
      const prices = toDisplayPrices(item.prices);
      if (prices) result.set(item.id, prices);
    }
    return result;
  } catch (err) {
    logger.warn({
      event: 'store_api_request',
      code: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'network',
      path: url.pathname,
    });
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Products with their wc/v3 prices replaced by the displayed ones, where the Store API gave
 * them. A product with no price keeps none (so it stays unpurchasable rather than becoming a
 * $0 item), and a product that is not on sale keeps `salePrice: null`.
 */
export function withDisplayPrices(
  products: Product[],
  display: Map<number, DisplayPrices>,
): Product[] {
  return products.map((product) => {
    const prices = display.get(product.id);
    if (!prices || product.price.trim() === '') return product;
    return {
      ...product,
      price: prices.price,
      regularPrice: prices.regularPrice,
      salePrice: product.salePrice === null ? null : prices.salePrice,
    };
  });
}
