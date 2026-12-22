import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { CartLiveRegion } from '@/components/cart/CartLiveRegion';
import { useCartStore } from '@/lib/cart/store';
import type { CartItem } from '@/lib/types';

const mug: CartItem = {
  productId: 1,
  slug: 'mug',
  name: 'Mug',
  priceAtAdd: '8.00',
  image: null,
  quantity: 1,
};

describe('CartLiveRegion', () => {
  beforeEach(() => {
    useCartStore.setState({ items: [], announcement: '' });
  });

  it('announces nothing for a cart that was loaded, changed or emptied', () => {
    render(<CartLiveRegion />);
    act(() => useCartStore.setState({ items: [mug] }));
    act(() => useCartStore.getState().updateQuantity(1, 2));
    act(() => useCartStore.getState().removeItem(1));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('announces the product that was added', () => {
    render(<CartLiveRegion />);
    act(() =>
      useCartStore.getState().addItem({
        productId: 2,
        slug: 'lamp',
        name: 'Lamp',
        priceAtAdd: '30.00',
        image: null,
      }),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Added Lamp to cart');
  });
});
