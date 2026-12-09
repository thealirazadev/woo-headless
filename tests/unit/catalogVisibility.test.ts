import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WcProduct } from '@/lib/woocommerce/types';

vi.mock('@/lib/woocommerce/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/woocommerce/client')>();
  return { ...actual, wooGet: vi.fn() };
});

vi.mock('@/lib/woocommerce/store-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/woocommerce/store-api')>();
  return { ...actual, getDisplayPrices: vi.fn().mockResolvedValue(new Map()) };
});

import { wooGet } from '@/lib/woocommerce/client';
import { getProductBySlug, getProducts } from '@/lib/woocommerce/products';

function product(slug: string, catalogVisibility?: string): WcProduct {
  return {
    id: slug.length,
    slug,
    name: slug,
    price: '5',
    purchasable: true,
    ...(catalogVisibility ? { catalog_visibility: catalogVisibility } : {}),
  };
}

const catalog: WcProduct[] = [
  product('everywhere', 'visible'),
  product('shop-only', 'catalog'),
  product('search-only', 'search'),
  product('secret', 'hidden'),
  product('legacy'),
];

function slugs(items: { slug: string }[]): string[] {
  return items.map((item) => item.slug);
}

describe('catalog visibility', () => {
  beforeEach(() => {
    vi.mocked(wooGet).mockReset();
    vi.mocked(wooGet).mockResolvedValue({ data: catalog, total: 5, totalPages: 1 } as never);
  });

  it('lists shop-visible products when browsing and drops hidden and search-only ones', async () => {
    const { items } = await getProducts({ category: 3 });
    expect(slugs(items)).toEqual(['everywhere', 'shop-only', 'legacy']);
  });

  it('lists search-visible products in search results and drops hidden and shop-only ones', async () => {
    const { items } = await getProducts({ search: 'mug' });
    expect(slugs(items)).toEqual(['everywhere', 'search-only', 'legacy']);
  });

  it('keeps the store totals so pagination still reaches every page', async () => {
    vi.mocked(wooGet).mockResolvedValue({ data: catalog, total: 40, totalPages: 4 } as never);
    const result = await getProducts({ page: 2 });
    expect(result.total).toBe(40);
    expect(result.totalPages).toBe(4);
  });

  it('still resolves a hidden product by slug, as WooCommerce does for direct links', async () => {
    vi.mocked(wooGet).mockResolvedValue({
      data: [product('secret', 'hidden')],
      total: 1,
      totalPages: 1,
    } as never);
    await expect(getProductBySlug('secret')).resolves.toMatchObject({ slug: 'secret' });
  });
});
