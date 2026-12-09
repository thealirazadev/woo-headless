import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CheckoutButton } from '@/components/cart/CheckoutButton';
import { useCartStore } from '@/lib/cart/store';
import type { CartItem } from '@/lib/types';

const widget: CartItem = {
  productId: 1,
  slug: 'widget',
  name: 'Widget',
  priceAtAdd: '9.99',
  image: null,
  quantity: 2,
};

function storeSays(products: Record<number, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ products }) }),
  );
}

const inStock = { price: '9.99', stockStatus: 'instock', purchasable: true, maxQuantity: null };

describe('CheckoutButton', () => {
  beforeEach(() => {
    useCartStore.setState({ items: [], cartChanges: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is disabled when the cart is empty', () => {
    render(<CheckoutButton storeBaseUrl="https://store.example.com" />);
    expect(screen.getByRole('button', { name: 'Checkout' })).toBeDisabled();
  });

  it('links to the store checkout with no secrets when the cart has items', () => {
    useCartStore.setState({ items: [{ ...widget, quantity: 1 }] });
    render(<CheckoutButton storeBaseUrl="https://store.example.com" />);
    const link = screen.getByRole('link', { name: 'Checkout' });
    const href = link.getAttribute('href') ?? '';
    expect(href).toContain('https://store.example.com/checkout');
    expect(href).not.toContain('consumer_key');
    expect(href).not.toContain('consumer_secret');
  });

  it('re-checks the cart and hands off when nothing changed', async () => {
    useCartStore.setState({ items: [widget] });
    storeSays({ 1: inStock });
    const navigate = vi.fn();
    render(<CheckoutButton storeBaseUrl="https://store.example.com" navigate={navigate} />);

    await userEvent.click(screen.getByRole('link', { name: 'Checkout' }));

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(
        'https://store.example.com/checkout-link/?products=1%3A2',
      ),
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('stays on the page and records the change when the price moved', async () => {
    useCartStore.setState({ items: [widget] });
    storeSays({ 1: { ...inStock, price: '12.00' } });
    const navigate = vi.fn();
    render(<CheckoutButton storeBaseUrl="https://store.example.com" navigate={navigate} />);

    await userEvent.click(screen.getByRole('link', { name: 'Checkout' }));

    await waitFor(() => expect(useCartStore.getState().cartChanges).toHaveLength(1));
    expect(useCartStore.getState().items[0]?.priceAtAdd).toBe('12.00');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('hands off with the quantities the store accepts after cutting one', async () => {
    useCartStore.setState({ items: [widget] });
    storeSays({ 1: { ...inStock, maxQuantity: 1 } });
    const navigate = vi.fn();
    render(<CheckoutButton storeBaseUrl="https://store.example.com" navigate={navigate} />);

    await userEvent.click(screen.getByRole('link', { name: 'Checkout' }));
    await waitFor(() => expect(useCartStore.getState().items[0]?.quantity).toBe(1));
    expect(navigate).not.toHaveBeenCalled();

    // A second press goes through: the cart now matches the store.
    await userEvent.click(screen.getByRole('link', { name: 'Checkout' }));
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(
        'https://store.example.com/checkout-link/?products=1%3A1',
      ),
    );
  });

  it('still hands off when the store cannot be asked', async () => {
    useCartStore.setState({ items: [widget] });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const navigate = vi.fn();
    render(<CheckoutButton storeBaseUrl="https://store.example.com" navigate={navigate} />);

    await userEvent.click(screen.getByRole('link', { name: 'Checkout' }));

    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
  });
});
