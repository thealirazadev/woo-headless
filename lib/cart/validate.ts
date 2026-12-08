import type { CartItem } from '@/lib/types';

/**
 * Most a single cart line can hold. Keeps the checkout link readable (a quantity such as
 * 1e21 would be serialised as "1e+21") and stops a held-down "+" from running away.
 */
export const MAX_LINE_QUANTITY = 99;

const MAX_TEXT_LENGTH = 600;
const NUMERIC_PRICE = /^\d+(?:\.\d+)?$/;

/**
 * Clamps a quantity to a whole number between 1 and the line's limit: the product's own
 * `maxQuantity` when it has one, never more than MAX_LINE_QUANTITY.
 */
export function clampQuantity(quantity: number, maxQuantity?: number): number {
  const rounded = Math.floor(quantity);
  if (!Number.isFinite(rounded) || rounded < 1) return 1;
  return Math.min(rounded, maxQuantity ?? MAX_LINE_QUANTITY, MAX_LINE_QUANTITY);
}

/** A usable per-product limit, or undefined. */
export function toMaxQuantity(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= MAX_LINE_QUANTITY
    ? value
    : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= MAX_TEXT_LENGTH
  );
}

/** Only root-relative paths and https URLs reach next/image; anything else uses the placeholder. */
function toImage(value: unknown): CartItem['image'] {
  if (
    !isRecord(value) ||
    typeof value.src !== 'string' ||
    typeof value.alt !== 'string'
  ) {
    return null;
  }
  const { src, alt } = value;
  if (src.startsWith('/') && !src.startsWith('//')) return { src, alt };
  try {
    return new URL(src).protocol === 'https:' ? { src, alt } : null;
  } catch {
    return null;
  }
}

function toCartItem(value: unknown): CartItem | null {
  if (!isRecord(value)) return null;
  const { productId, slug, name, priceAtAdd, image, quantity } = value;
  const maxQuantity = toMaxQuantity(value.maxQuantity);

  if (
    typeof productId !== 'number' ||
    !Number.isSafeInteger(productId) ||
    productId < 1
  ) {
    return null;
  }
  if (!isText(slug) || !isText(name)) return null;
  if (typeof priceAtAdd !== 'string' || !NUMERIC_PRICE.test(priceAtAdd)) return null;
  if (typeof quantity !== 'number' || Number.isNaN(quantity)) return null;

  return {
    productId,
    slug,
    name,
    priceAtAdd,
    image: toImage(image),
    quantity: clampQuantity(quantity, maxQuantity),
    ...(maxQuantity === undefined ? {} : { maxQuantity }),
  };
}

/**
 * Rebuilds cart lines from untrusted data such as the copy persisted in localStorage, which
 * may be stale, hand-edited, or written by an older build. Lines that cannot be read are
 * dropped, quantities are clamped, unusable images fall back to the placeholder, and
 * repeated product ids are merged into one line.
 */
export function sanitizeCartItems(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return [];

  const byId = new Map<number, CartItem>();
  for (const raw of value) {
    const item = toCartItem(raw);
    if (!item) continue;
    const existing = byId.get(item.productId);
    byId.set(
      item.productId,
      existing
        ? {
            ...existing,
            quantity: clampQuantity(existing.quantity + item.quantity, existing.maxQuantity),
          }
        : item,
    );
  }
  return [...byId.values()];
}
