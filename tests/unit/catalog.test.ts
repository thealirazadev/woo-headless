import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WcCategory, WcProduct } from '@/lib/woocommerce/types';

vi.mock('@/lib/woocommerce/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/woocommerce/client')>();
  return { ...actual, wooGet: vi.fn() };
});

vi.mock('@/lib/woocommerce/store-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/woocommerce/store-api')>();
  return { ...actual, getDisplayPrices: vi.fn().mockResolvedValue(new Map()) };
});

import { wooGet, WooCommerceError } from '@/lib/woocommerce/client';
import { getDisplayPrices } from '@/lib/woocommerce/store-api';
import { getProductBySlug, getProducts, getProductsByIds } from '@/lib/woocommerce/products';
import {
  getCategories,
  getCategoryBySlug,
  MAX_CATEGORY_PAGES,
} from '@/lib/woocommerce/categories';

const rawProduct: WcProduct = {
  id: 7,
  slug: 'mug',
  name: 'Mug',
  price: '8',
  purchasable: true,
};
const rawCategory: WcCategory = { id: 3, name: 'Mugs', slug: 'mugs', count: 1 };

function respond(data: unknown, total = 1, totalPages = 1) {
  vi.mocked(wooGet).mockResolvedValue({ data, total, totalPages } as never);
}

describe('getProducts', () => {
  beforeEach(() => {
    vi.mocked(wooGet).mockReset();
  });

  it('requests published products and maps them with pagination totals', async () => {
    respond([rawProduct], 30, 3);
    const result = await getProducts({ page: 2, category: 4, search: 'mug' });
    expect(wooGet).toHaveBeenCalledWith('/products', {
      page: 2,
      per_page: 12,
      status: 'publish',
      category: 4,
      search: 'mug',
    });
    expect(result.total).toBe(30);
    expect(result.totalPages).toBe(3);
    expect(result.items[0]?.name).toBe('Mug');
  });

  it('clamps the page and page size to the allowed range', async () => {
    respond([]);
    await getProducts({ page: -3, perPage: 500 });
    expect(wooGet).toHaveBeenCalledWith(
      '/products',
      expect.objectContaining({ page: 1, per_page: 24 }),
    );
  });
});

describe('getProductBySlug', () => {
  beforeEach(() => {
    vi.mocked(wooGet).mockReset();
  });

  it('returns the first published match', async () => {
    respond([rawProduct]);
    await expect(getProductBySlug('mug')).resolves.toMatchObject({ id: 7, slug: 'mug' });
    expect(wooGet).toHaveBeenCalledWith('/products', { slug: 'mug', status: 'publish' });
  });

  it('throws not_found when nothing matches', async () => {
    respond([]);
    const error = await getProductBySlug('gone').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WooCommerceError);
    expect((error as WooCommerceError).code).toBe('not_found');
  });
});

describe('categories', () => {
  beforeEach(() => {
    vi.mocked(wooGet).mockReset();
  });

  it('hides empty categories by default', async () => {
    respond([rawCategory]);
    const categories = await getCategories();
    expect(wooGet).toHaveBeenCalledTimes(1);
    expect(wooGet).toHaveBeenCalledWith('/products/categories', {
      per_page: 100,
      page: 1,
      hide_empty: true,
    });
    expect(categories[0]?.name).toBe('Mugs');
  });

  it('follows X-WP-TotalPages past the first 100 categories, in page order', async () => {
    const pageOf = (page: number): WcCategory[] =>
      Array.from({ length: page === 3 ? 5 : 100 }, (_, i) => ({
        id: (page - 1) * 100 + i + 1,
        name: `Category ${(page - 1) * 100 + i + 1}`,
        slug: `category-${(page - 1) * 100 + i + 1}`,
        count: 1,
      }));
    vi.mocked(wooGet).mockImplementation((async (
      _path: string,
      params: { page: number },
    ) => ({ data: pageOf(params.page), total: 205, totalPages: 3 })) as never);

    const categories = await getCategories(false);

    expect(wooGet).toHaveBeenCalledTimes(3);
    expect(wooGet).toHaveBeenNthCalledWith(3, '/products/categories', {
      per_page: 100,
      page: 3,
      hide_empty: false,
    });
    expect(categories).toHaveLength(205);
    expect(categories.map((c) => c.id)).toEqual(
      Array.from({ length: 205 }, (_, i) => i + 1),
    );
  });

  it('drops a category repeated across pages when the store changes mid-walk', async () => {
    vi.mocked(wooGet)
      .mockResolvedValueOnce({ data: [rawCategory], total: 2, totalPages: 2 } as never)
      .mockResolvedValueOnce({
        data: [rawCategory, { ...rawCategory, id: 4, slug: 'cups', name: 'Cups' }],
        total: 2,
        totalPages: 2,
      } as never);

    const categories = await getCategories();

    expect(categories.map((c) => c.slug)).toEqual(['mugs', 'cups']);
  });

  it('stops at the page cap and logs that the list was truncated', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(wooGet).mockImplementation((async (
      _path: string,
      params: { page: number },
    ) => ({
      data: [{ ...rawCategory, id: params.page, slug: `c-${params.page}` }],
      total: 5000,
      totalPages: 50,
    })) as never);

    const categories = await getCategories();

    expect(wooGet).toHaveBeenCalledTimes(MAX_CATEGORY_PAGES);
    expect(categories).toHaveLength(MAX_CATEGORY_PAGES);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('woocommerce_categories_truncated'),
    );
    warn.mockRestore();
  });

  it('propagates a failure on a later page instead of returning a partial list', async () => {
    vi.mocked(wooGet)
      .mockResolvedValueOnce({ data: [rawCategory], total: 150, totalPages: 2 } as never)
      .mockRejectedValueOnce(new WooCommerceError('down', 503, 'retryable'));

    await expect(getCategories()).rejects.toMatchObject({ code: 'retryable' });
  });

  it('resolves a category by slug and throws not_found when missing', async () => {
    respond([rawCategory]);
    await expect(getCategoryBySlug('mugs')).resolves.toMatchObject({ id: 3 });
    respond([]);
    const error = await getCategoryBySlug('nope').catch((e: unknown) => e);
    expect((error as WooCommerceError).code).toBe('not_found');
  });
});

describe('getProductsByIds', () => {
  beforeEach(() => {
    vi.mocked(wooGet).mockReset();
  });

  it('fetches the published products with those ids, fresh, in one request', async () => {
    respond([rawProduct, { ...rawProduct, id: 99, slug: 'other' }]);
    const result = await getProductsByIds([7, 8]);
    expect(wooGet).toHaveBeenCalledWith(
      '/products',
      { include: '7,8', per_page: 2, status: 'publish' },
      { fresh: true },
    );
    // A product the store sent but nobody asked for is ignored.
    expect(result.map((product) => product.id)).toEqual([7]);
  });

  it('makes no request for an empty list', async () => {
    expect(await getProductsByIds([])).toEqual([]);
    expect(wooGet).not.toHaveBeenCalled();
  });
});

describe('displayed prices', () => {
  beforeEach(() => {
    vi.mocked(wooGet).mockReset();
    vi.mocked(getDisplayPrices).mockReset();
  });

  const taxed = new Map([[7, { price: '9.60', regularPrice: '9.60', salePrice: '9.60' }]]);

  it('lists products at the price the store displays', async () => {
    respond([rawProduct]);
    vi.mocked(getDisplayPrices).mockResolvedValue(taxed);
    const result = await getProducts();
    expect(getDisplayPrices).toHaveBeenCalledWith([7]);
    expect(result.items[0]?.price).toBe('9.60');
  });

  it('shows a product page at the price the store displays', async () => {
    respond([rawProduct]);
    vi.mocked(getDisplayPrices).mockResolvedValue(taxed);
    expect((await getProductBySlug('mug')).price).toBe('9.60');
  });

  it('refreshes the cart with the displayed price, uncached', async () => {
    respond([rawProduct]);
    vi.mocked(getDisplayPrices).mockResolvedValue(taxed);
    expect((await getProductsByIds([7]))[0]?.price).toBe('9.60');
    expect(getDisplayPrices).toHaveBeenCalledWith([7], { fresh: true });
  });

  it('keeps the REST price when the Store API gives none', async () => {
    respond([rawProduct]);
    vi.mocked(getDisplayPrices).mockResolvedValue(new Map());
    expect((await getProducts()).items[0]?.price).toBe('8');
  });
});
