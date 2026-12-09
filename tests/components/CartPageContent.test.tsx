import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CartPageContent } from '@/components/cart/CartPageContent';
import { useCartStore } from '@/lib/cart/store';
import type { CartItem } from '@/lib/types';

const items: CartItem[] = [
  { productId: 1, slug: 'mug', name: 'Mug', priceAtAdd: '8.00', image: null, quantity: 1 },
  { productId: 2, slug: 'lamp', name: 'Lamp', priceAtAdd: '30.00', image: null, quantity: 1 },
];

describe('CartPageContent', () => {
  beforeEach(() => {
    useCartStore.setState({ items, cartChanges: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('re-checks prices and stock on load and tells the shopper what changed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          products: {
            1: { price: '9.00', stockStatus: 'instock', purchasable: true, maxQuantity: null },
          },
        }),
      }),
    );

    render(<CartPageContent storeBaseUrl="https://store.example.com" />);

    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent('The price of Mug changed from $8.00 to $9.00.');
    expect(notice).toHaveTextContent('Lamp is no longer available and was removed from your cart.');
    await waitFor(() => expect(screen.getByText('Subtotal').nextSibling).toHaveTextContent('$9.00'));

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows no notice when the cart still matches the store', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        products: {
          1: { price: '8', stockStatus: 'instock', purchasable: true, maxQuantity: null },
          2: { price: '30', stockStatus: 'onbackorder', purchasable: true, maxQuantity: null },
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<CartPageContent storeBaseUrl="https://store.example.com" />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Mug')).toBeInTheDocument();
    expect(screen.getByText('Lamp')).toBeInTheDocument();
  });
});
