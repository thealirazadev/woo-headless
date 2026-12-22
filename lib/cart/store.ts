'use client';

import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { CartItem } from '@/lib/types';
import { clampQuantity, sanitizeCartItems, toMaxQuantity } from '@/lib/cart/validate';
import {
  applyCartRefresh,
  fetchCartSnapshot,
  MAX_REFRESH_IDS,
  type CartChange,
  type CartSnapshot,
} from '@/lib/cart/refresh';

const CART_STORAGE_KEY = 'woo-headless-cart';

export interface AddToCartInput {
  productId: number;
  slug: string;
  name: string;
  priceAtAdd: string;
  image: { src: string; alt: string } | null;
  quantity?: number;
  /** The product's own limit (Product.maxQuantity); omitted or null for none. */
  maxQuantity?: number | null;
}

interface CartState {
  items: CartItem[];
  isDrawerOpen: boolean;
  /** What the live region last announced: set by addItem only. Not persisted. */
  announcement: string;
  addItem: (input: AddToCartInput) => void;
  updateQuantity: (productId: number, quantity: number) => void;
  removeItem: (productId: number) => void;
  clear: () => void;
  /** What the last refresh against the store changed; shown until dismissed. Not persisted. */
  cartChanges: CartChange[];
  /** `checked`: the ids the snapshot was requested for (see applyCartRefresh). */
  applySnapshot: (snapshot: CartSnapshot, checked?: ReadonlySet<number>) => CartChange[];
  dismissCartChanges: () => void;
  openDrawer: () => void;
  closeDrawer: () => void;
}

/**
 * `localStorage` does not exist during server rendering. `createJSONStorage`'s getter runs
 * eagerly, and letting it throw makes zustand's persist middleware skip attaching `.persist`
 * entirely (breaking `useCartHydrated` at prerender time) - so fall back to a no-op storage
 * on the server and only touch the real `localStorage` in the browser.
 */
function getCartStorage(): Storage {
  if (typeof window === 'undefined') {
    return {
      length: 0,
      clear: () => {},
      key: () => null,
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    };
  }
  return window.localStorage;
}

/** The line with a new quantity under `limit`, the product's latest known limit. */
function withLimit(item: CartItem, quantity: number, limit: number | undefined): CartItem {
  const next: CartItem = { ...item, quantity: clampQuantity(quantity, limit) };
  if (limit === undefined) delete next.maxQuantity;
  else next.maxQuantity = limit;
  return next;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      isDrawerOpen: false,
      announcement: '',
      addItem: (input) =>
        set((state) => {
          const maxQuantity = toMaxQuantity(input.maxQuantity);
          const quantity = clampQuantity(input.quantity ?? 1, maxQuantity);
          const existing = state.items.find((item) => item.productId === input.productId);
          const announcement = `Added ${input.name} to cart`;

          if (!existing) {
            return {
              announcement,
              items: [
                ...state.items,
                {
                  productId: input.productId,
                  slug: input.slug,
                  name: input.name,
                  priceAtAdd: input.priceAtAdd,
                  image: input.image,
                  quantity,
                  ...(maxQuantity === undefined ? {} : { maxQuantity }),
                },
              ],
            };
          }

          return {
            announcement,
            items: state.items.map((item) =>
              item.productId === input.productId
                ? withLimit(
                    item,
                    item.quantity + quantity,
                    // A caller that passes the product's limit (even null) has fresher data.
                    input.maxQuantity === undefined ? item.maxQuantity : maxQuantity,
                  )
                : item,
            ),
          };
        }),
      updateQuantity: (productId, quantity) =>
        set((state) => ({
          items: state.items.map((item) =>
            item.productId === productId
              ? { ...item, quantity: clampQuantity(quantity, item.maxQuantity) }
              : item,
          ),
        })),
      removeItem: (productId) =>
        set((state) => ({ items: state.items.filter((item) => item.productId !== productId) })),
      clear: () => set({ items: [] }),
      cartChanges: [],
      applySnapshot: (snapshot, checked) => {
        // Applied to the lines as they are now, not as they were when the request went out,
        // so a quantity changed while it was in flight is kept, and a line added meanwhile
        // (outside `checked`) is left alone instead of being removed as unavailable.
        const { items, changes } = applyCartRefresh(get().items, snapshot, checked);
        set({ items, cartChanges: changes });
        return changes;
      },
      dismissCartChanges: () => set({ cartChanges: [] }),
      openDrawer: () => set({ isDrawerOpen: true }),
      closeDrawer: () => set({ isDrawerOpen: false }),
    }),
    {
      name: CART_STORAGE_KEY,
      storage: createJSONStorage(getCartStorage),
      partialize: (state) => ({ items: state.items }),
      // The stored copy is outside our control (stale builds, hand edits, other scripts on
      // the origin), so rebuild it instead of trusting its shape.
      merge: (persisted, current) => ({
        ...current,
        items: sanitizeCartItems((persisted as { items?: unknown } | null)?.items),
      }),
    },
  ),
);

/** True once the persisted cart has been read from localStorage. Guards SSR/hydration mismatches. */
export function useCartHydrated(): boolean {
  const [hydrated, setHydrated] = useState(() => useCartStore.persist.hasHydrated());

  useEffect(() => {
    setHydrated(useCartStore.persist.hasHydrated());
    return useCartStore.persist.onFinishHydration(() => setHydrated(true));
  }, []);

  return hydrated;
}

/**
 * Re-checks every cart line against the store's current price and stock and applies the
 * result (see applyCartRefresh). Resolves to what changed, or null when the store could not
 * be asked, in which case the cart is left as it is.
 */
export async function refreshCart(): Promise<CartChange[] | null> {
  const ids = useCartStore.getState().items.map((item) => item.productId);
  if (ids.length === 0) return [];

  const snapshot: CartSnapshot = {};
  for (let start = 0; start < ids.length; start += MAX_REFRESH_IDS) {
    const part = await fetchCartSnapshot(ids.slice(start, start + MAX_REFRESH_IDS));
    if (part === null) return null;
    Object.assign(snapshot, part);
  }
  return useCartStore.getState().applySnapshot(snapshot, new Set(ids));
}
