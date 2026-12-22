'use client';

import type { ReactElement } from 'react';
import { useCartStore } from '@/lib/cart/store';

/**
 * Visually hidden live region that announces cart additions to assistive tech. It reads what
 * addItem announced rather than the last cart line, so loading a saved cart, changing a
 * quantity or removing a line does not announce an addition that never happened.
 */
export function CartLiveRegion(): ReactElement {
  const message = useCartStore((state) => state.announcement);

  return (
    <div role="status" aria-live="polite" className="sr-only">
      {message}
    </div>
  );
}
