'use client';

import { useState } from 'react';
import type { MouseEvent, ReactElement } from 'react';
import { refreshCart, useCartStore, useCartHydrated } from '@/lib/cart/store';
import { buildCheckoutUrl } from '@/lib/cart/checkout';
import { Button } from '@/components/ui/Button';

interface CheckoutButtonProps {
  storeBaseUrl: string;
  /** How to leave for the store; replaced in tests. */
  navigate?: (url: string) => void;
}

function goTo(url: string): void {
  window.location.assign(url);
}

/**
 * Redirects to the WooCommerce store checkout with the current cart. Disabled when empty.
 *
 * Before leaving, the cart is re-checked against the store's current prices and stock. When
 * that changes anything the shopper stays here and sees what changed; a second press then
 * hands off the cart as it now stands. When the store cannot be asked, the handoff goes ahead:
 * WooCommerce prices and validates the order itself.
 */
export function CheckoutButton({ storeBaseUrl, navigate = goTo }: CheckoutButtonProps): ReactElement {
  const items = useCartStore((state) => state.items);
  const hydrated = useCartHydrated();
  const [checking, setChecking] = useState(false);
  const cartItems = hydrated ? items : [];

  if (cartItems.length === 0) {
    return (
      <Button type="button" disabled className="w-full justify-center">
        Checkout
      </Button>
    );
  }

  async function onClick(event: MouseEvent<HTMLAnchorElement>): Promise<void> {
    // Let the browser handle opening the link elsewhere (new tab, window, download).
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    if (checking) return;

    setChecking(true);
    try {
      const changes = await refreshCart();
      if (changes !== null && changes.length > 0) return;
      const current = useCartStore.getState().items;
      if (current.length > 0) navigate(buildCheckoutUrl(storeBaseUrl, current));
    } finally {
      setChecking(false);
    }
  }

  return (
    <Button
      href={buildCheckoutUrl(storeBaseUrl, cartItems)}
      onClick={onClick}
      aria-busy={checking}
      className="w-full justify-center"
    >
      {checking ? 'Checking your cart…' : 'Checkout'}
    </Button>
  );
}
