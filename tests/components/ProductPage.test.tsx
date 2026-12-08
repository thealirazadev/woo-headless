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
import ProductPage, { generateStaticParams } from '@/app/product/[slug]/page';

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
  description: '<p>Great widget</p>',
  shortDescription: '',
  images: [{ src: '/w.jpg', alt: 'Widget photo' }],
  stockStatus: 'instock',
  purchasable: true,
  maxQuantity: null,
  categories: [],
};

describe('ProductPage', () => {
  beforeEach(() => {
    vi.mocked(getProductBySlug).mockReset();
  });

  it('renders product name, price, and description for a valid slug', async () => {
    vi.mocked(getProductBySlug).mockResolvedValue(product);
    const element = await ProductPage({ params: Promise.resolve({ slug: 'widget' }) });
    render(element);
    expect(screen.getByRole('heading', { name: 'Widget' })).toBeInTheDocument();
    expect(screen.getByText('$9.99')).toBeInTheDocument();
    expect(screen.getByText('Great widget')).toBeInTheDocument();
  });

  it('calls notFound when the product does not exist', async () => {
    vi.mocked(getProductBySlug).mockRejectedValue(
      new WooCommerceError('Product not found', 404, 'not_found'),
    );
    await expect(
      ProductPage({ params: Promise.resolve({ slug: 'unknown' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('builds no paths ahead of time so each product renders on demand as ISR', () => {
    expect(generateStaticParams()).toEqual([]);
  });

  it('calls notFound for a malformed slug without hitting the API', async () => {
    await expect(
      ProductPage({ params: Promise.resolve({ slug: 'Not Valid!' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getProductBySlug).not.toHaveBeenCalled();
  });

  it.each([
    ['an underscore slug', 't_shirt', 't_shirt'],
    ['an encoded non-ASCII slug', 'caf%C3%A9', 'caf%c3%a9'],
    ['a decoded non-ASCII slug', 'café', 'caf%c3%a9'],
  ])('looks up %s in the form WordPress stores', async (_label, param, stored) => {
    vi.mocked(getProductBySlug).mockResolvedValue({ ...product, slug: stored });
    const element = await ProductPage({ params: Promise.resolve({ slug: param }) });
    render(element);
    expect(getProductBySlug).toHaveBeenCalledWith(stored);
    expect(screen.getByRole('heading', { name: 'Widget' })).toBeInTheDocument();
  });
});
