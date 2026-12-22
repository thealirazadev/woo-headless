import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CartLineItem } from '@/components/cart/CartLineItem';
import { useCartStore } from '@/lib/cart/store';
import { MAX_LINE_QUANTITY } from '@/lib/cart/validate';
import type { CartItem } from '@/lib/types';

const item: CartItem = {
  productId: 1,
  slug: 'widget',
  name: 'Widget',
  priceAtAdd: '9.99',
  image: { src: '/w.jpg', alt: 'Widget photo' },
  quantity: 2,
};

describe('CartLineItem', () => {
  beforeEach(() => {
    useCartStore.setState({ items: [item] });
  });

  it('renders name, unit price, quantity, and line total', () => {
    render(<CartLineItem item={item} />);
    expect(screen.getByText('Widget')).toBeInTheDocument();
    expect(screen.getByText('$9.99')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('$19.98')).toBeInTheDocument();
  });

  it('disables the decrease control at quantity 1', () => {
    render(<CartLineItem item={{ ...item, quantity: 1 }} />);
    expect(screen.getByLabelText('Decrease quantity of Widget')).toBeDisabled();
  });

  it('disables the increase control at the maximum quantity', () => {
    render(<CartLineItem item={{ ...item, quantity: MAX_LINE_QUANTITY }} />);
    expect(screen.getByLabelText('Increase quantity of Widget')).toBeDisabled();
    expect(screen.getByLabelText('Decrease quantity of Widget')).toBeEnabled();
  });

  it("disables the increase control at the line's own limit", () => {
    render(<CartLineItem item={{ ...item, quantity: 1, maxQuantity: 1 }} />);
    expect(screen.getByLabelText('Increase quantity of Widget')).toBeDisabled();
  });

  it('increases the quantity in the store when clicking +', async () => {
    const user = userEvent.setup();
    render(<CartLineItem item={item} />);
    await user.click(screen.getByLabelText('Increase quantity of Widget'));
    expect(useCartStore.getState().items.find((i) => i.productId === 1)?.quantity).toBe(3);
  });

  it('removes the item from the store when clicking Remove', async () => {
    const user = userEvent.setup();
    render(<CartLineItem item={item} />);
    await user.click(screen.getByRole('button', { name: 'Remove Widget' }));
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  describe('thumbnail', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('serves an allowed store image through the optimizer', () => {
      vi.stubEnv(
        'STORE_IMAGE_PATTERNS',
        JSON.stringify([{ protocol: 'https', hostname: 'store.example.com' }]),
      );
      const src = 'https://store.example.com/wp-content/uploads/w.jpg';
      render(<CartLineItem item={{ ...item, image: { src, alt: 'Widget photo' } }} />);
      expect(screen.getByAltText('Widget photo').getAttribute('src')).toMatch(/^\/_next\/image\?/);
    });

    it('loads an image from a host outside the allowlist directly', () => {
      vi.stubEnv(
        'STORE_IMAGE_PATTERNS',
        JSON.stringify([{ protocol: 'https', hostname: 'store.example.com' }]),
      );
      const src = 'https://media.othercdn.net/w.jpg';
      render(<CartLineItem item={{ ...item, image: { src, alt: 'Widget photo' } }} />);
      expect(screen.getByAltText('Widget photo')).toHaveAttribute('src', src);
    });
  });
});
