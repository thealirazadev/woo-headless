import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { WooCommerceError } from '@/lib/woocommerce/client';
import type { Product } from '@/lib/types';

vi.mock('@/lib/woocommerce/products', () => ({
  getProductBySlug: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  notFound: (): never => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

import { getProductBySlug } from '@/lib/woocommerce/products';
import ProductLayout from '@/app/product/[slug]/layout';

const product: Product = {
  id: 1,
  slug: 'widget',
  name: 'Widget',
  permalink: 'https://store.example.com/product/widget',
  type: 'simple',
  priceHtml: '',
  price: '9.99',
  regularPrice: '9.99',
  salePrice: null,
  onSale: false,
  description: '',
  shortDescription: '',
  images: [],
  stockStatus: 'instock',
  purchasable: true,
  maxQuantity: null,
  categories: [],
};

describe('ProductLayout', () => {
  beforeEach(() => {
    vi.mocked(getProductBySlug).mockReset();
  });

  it('renders the page for a product that exists', async () => {
    vi.mocked(getProductBySlug).mockResolvedValue(product);
    const element = await ProductLayout({
      params: Promise.resolve({ slug: 'widget' }),
      children: <p>product page</p>,
    });
    render(element);
    expect(screen.getByText('product page')).toBeInTheDocument();
    expect(getProductBySlug).toHaveBeenCalledWith('widget');
  });

  it('calls notFound before the page renders for an unknown product', async () => {
    vi.mocked(getProductBySlug).mockRejectedValue(
      new WooCommerceError('Product not found', 404, 'not_found'),
    );
    await expect(
      ProductLayout({
        params: Promise.resolve({ slug: 'does-not-exist' }),
        children: <p>product page</p>,
      }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('looks up a non-ASCII slug in the form WordPress stores, however it is spelled', async () => {
    vi.mocked(getProductBySlug).mockResolvedValue(product);
    const element = await ProductLayout({
      params: Promise.resolve({ slug: 'CAF%C3%A9' }),
      children: <p>product page</p>,
    });
    render(element);
    expect(screen.getByText('product page')).toBeInTheDocument();
    expect(getProductBySlug).toHaveBeenCalledWith('caf%c3%a9');
  });

  it('calls notFound for a malformed slug without hitting the API', async () => {
    await expect(
      ProductLayout({
        params: Promise.resolve({ slug: '../etc/passwd' }),
        children: <p>product page</p>,
      }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getProductBySlug).not.toHaveBeenCalled();
  });

  it('lets store outages reach the error boundary instead of a 404', async () => {
    vi.mocked(getProductBySlug).mockRejectedValue(
      new WooCommerceError('WooCommerce is temporarily unavailable', 503, 'retryable'),
    );
    await expect(
      ProductLayout({
        params: Promise.resolve({ slug: 'widget' }),
        children: <p>product page</p>,
      }),
    ).rejects.toThrow('WooCommerce is temporarily unavailable');
  });
});
