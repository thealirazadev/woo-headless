import type { CartItem, StockStatus } from '@/lib/types';
import { formatPrice } from '@/lib/format';
import { clampQuantity, toMaxQuantity } from '@/lib/cart/validate';

/** Where the cart asks the server for current prices and stock (app/api/cart/refresh). */
export const CART_REFRESH_PATH = '/api/cart/refresh';

/** Most lines one refresh covers; the REST API returns at most 100 products per request. */
export const MAX_REFRESH_IDS = 100;

const NUMERIC_PRICE = /^\d+(?:\.\d+)?$/;

/** What the store says about one product now. */
export interface FreshLine {
  price: string;
  stockStatus: StockStatus;
  purchasable: boolean;
  maxQuantity: number | null;
}

/** Current data per product id; a missing id is a product the store no longer offers. */
export type CartSnapshot = Record<number, FreshLine>;

export type CartChange =
  | { kind: 'price'; productId: number; name: string; from: string; to: string }
  | { kind: 'quantity'; productId: number; name: string; from: number; to: number }
  | { kind: 'removed'; productId: number; name: string };

function canBuy(line: FreshLine | undefined): line is FreshLine {
  return (
    line !== undefined &&
    line.purchasable &&
    line.stockStatus !== 'outofstock' &&
    NUMERIC_PRICE.test(line.price)
  );
}

/**
 * Brings cart lines in line with the store: a changed price replaces the one the line was
 * added at, a quantity above the stock on hand (or a sold-individually limit) is cut to it, and
 * a product the store no longer sells is removed. Returns the new lines and what changed, so
 * the shopper can be told before checkout instead of finding out at the store.
 *
 * `checked` is the set of product ids the snapshot was requested for. A line outside it (one
 * added while the request was in flight) was never asked about, so it is kept as it is rather
 * than taken for a product the store no longer offers. Without it, every line is checked.
 */
export function applyCartRefresh(
  items: CartItem[],
  snapshot: CartSnapshot,
  checked?: ReadonlySet<number>,
): { items: CartItem[]; changes: CartChange[] } {
  const changes: CartChange[] = [];
  const next: CartItem[] = [];

  for (const item of items) {
    if (checked && !checked.has(item.productId)) {
      next.push(item);
      continue;
    }

    const line = snapshot[item.productId];
    if (!canBuy(line)) {
      changes.push({ kind: 'removed', productId: item.productId, name: item.name });
      continue;
    }

    const updated: CartItem = { ...item };
    if (Number(line.price) !== Number(item.priceAtAdd)) {
      changes.push({
        kind: 'price',
        productId: item.productId,
        name: item.name,
        from: item.priceAtAdd,
        to: line.price,
      });
      updated.priceAtAdd = line.price;
    }

    const limit = toMaxQuantity(line.maxQuantity);
    if (limit === undefined) delete updated.maxQuantity;
    else updated.maxQuantity = limit;

    const quantity = clampQuantity(item.quantity, limit);
    if (quantity !== item.quantity) {
      changes.push({
        kind: 'quantity',
        productId: item.productId,
        name: item.name,
        from: item.quantity,
        to: quantity,
      });
      updated.quantity = quantity;
    }

    next.push(updated);
  }

  return { items: next, changes };
}

/** One sentence per change, for the notice above the cart total. */
export function describeCartChange(change: CartChange): string {
  switch (change.kind) {
    case 'price':
      return `The price of ${change.name} changed from ${formatPrice(change.from)} to ${formatPrice(change.to)}.`;
    case 'quantity':
      return `Only ${change.to} of ${change.name} can be ordered, so your cart now holds ${change.to}.`;
    case 'removed':
      return `${change.name} is no longer available and was removed from your cart.`;
  }
}

/** The product ids of a refresh request body, deduplicated, or null when it is malformed. */
export function parseRefreshIds(body: unknown): number[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const ids = (body as { ids?: unknown }).ids;
  if (!Array.isArray(ids) || ids.length > MAX_REFRESH_IDS) return null;
  if (!ids.every((id) => typeof id === 'number' && Number.isSafeInteger(id) && id >= 1)) {
    return null;
  }
  return [...new Set(ids as number[])];
}

/**
 * Asks this app's server for the current store data of these products. Null when the check
 * could not be made (offline, store down): the caller then keeps the cart as it is, and the
 * store still validates everything at checkout.
 */
export async function fetchCartSnapshot(ids: number[]): Promise<CartSnapshot | null> {
  try {
    const response = await fetch(CART_REFRESH_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { products?: unknown };
    if (typeof body.products !== 'object' || body.products === null) return null;
    return body.products as CartSnapshot;
  } catch {
    return null;
  }
}
