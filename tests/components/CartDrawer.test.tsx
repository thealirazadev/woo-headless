import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { useCartStore } from '@/lib/cart/store';
import type { CartItem } from '@/lib/types';

const items: CartItem[] = [
  {
    productId: 1,
    slug: 'mug',
    name: 'Mug',
    priceAtAdd: '8.00',
    image: null,
    quantity: 1,
  },
  {
    productId: 2,
    slug: 'lamp',
    name: 'Lamp',
    priceAtAdd: '30.00',
    image: null,
    quantity: 1,
  },
];

function closeButton(): HTMLElement {
  return within(screen.getByRole('dialog')).getByRole('button', { name: 'Close cart' });
}

describe('CartDrawer focus trap', () => {
  beforeEach(() => {
    useCartStore.setState({ items, cartChanges: [], isDrawerOpen: true });
  });

  it('wraps Tab from the last control to the first after the cart changed', async () => {
    render(<CartDrawer storeBaseUrl="https://store.example.com" />);
    expect(closeButton()).toHaveFocus();

    act(() => useCartStore.setState({ items: [] }));
    const browse = screen.getByRole('link', { name: 'Browse products' });
    browse.focus();

    await userEvent.tab();
    expect(closeButton()).toHaveFocus();
  });

  it('brings focus back inside when the focused control was removed', async () => {
    render(<CartDrawer storeBaseUrl="https://store.example.com" />);
    const [removeFirst] = screen.getAllByRole('button', { name: /Remove/ });
    await userEvent.click(removeFirst!);
    expect(screen.getByRole('dialog')).not.toContainElement(
      document.activeElement as HTMLElement,
    );

    await userEvent.tab();
    expect(closeButton()).toHaveFocus();
  });
});
