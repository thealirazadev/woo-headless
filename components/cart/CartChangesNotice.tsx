'use client';

import type { ReactElement } from 'react';
import { useCartStore } from '@/lib/cart/store';
import { describeCartChange } from '@/lib/cart/refresh';

/**
 * Lists what the last check against the store changed in the cart (a new price, a quantity
 * cut to the stock on hand, a product removed), so the shopper sees it before checkout.
 */
export function CartChangesNotice(): ReactElement | null {
  const changes = useCartStore((state) => state.cartChanges);
  const dismiss = useCartStore((state) => state.dismissCartChanges);

  if (changes.length === 0) return null;

  return (
    <div
      role="status"
      className="mt-4 rounded-md border border-warning bg-surface-2 p-3 text-sm text-fg"
    >
      <p className="font-semibold">Your cart was updated to match the store:</p>
      <ul className="mt-1 list-disc pl-5">
        {changes.map((change) => (
          <li key={`${change.kind}-${change.productId}`}>{describeCartChange(change)}</li>
        ))}
      </ul>
      <button
        type="button"
        onClick={dismiss}
        className="mt-2 text-xs font-semibold text-fg hover:underline"
      >
        Dismiss
      </button>
    </div>
  );
}
