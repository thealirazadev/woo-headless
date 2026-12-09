import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/woocommerce/products', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/woocommerce/products')>();
  return { ...actual, getProductsByIds: vi.fn() };
});

import { POST } from '@/app/api/cart/refresh/route';
import { getProductsByIds } from '@/lib/woocommerce/products';
import { WooCommerceError } from '@/lib/woocommerce/client';
import type { Product } from '@/lib/types';

const product = {
  id: 7,
  slug: 'mug',
  name: 'Mug',
  price: '9.50',
  stockStatus: 'instock',
  purchasable: true,
  maxQuantity: 4,
  description: '<p>secret-ish</p>',
} as unknown as Product;

function post(body: string): Request {
  return new Request('https://shop.example/api/cart/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
}

describe('POST /api/cart/refresh', () => {
  beforeEach(() => {
    vi.mocked(getProductsByIds).mockReset();
  });

  it('returns current price and stock for the requested products, uncached', async () => {
    vi.mocked(getProductsByIds).mockResolvedValue([product]);

    const response = await POST(post(JSON.stringify({ ids: [7, 8] })));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(getProductsByIds).toHaveBeenCalledWith([7, 8]);
    expect(await response.json()).toEqual({
      products: {
        7: { price: '9.50', stockStatus: 'instock', purchasable: true, maxQuantity: 4 },
      },
    });
  });

  it('refuses a malformed body without asking the store', async () => {
    for (const body of ['not json', JSON.stringify({ ids: ['7'] }), JSON.stringify([7])]) {
      const response = await POST(post(body));
      expect(response.status).toBe(400);
    }
    expect(getProductsByIds).not.toHaveBeenCalled();
  });

  it('answers 502 when the store cannot be reached', async () => {
    vi.mocked(getProductsByIds).mockRejectedValue(
      new WooCommerceError('down', 503, 'retryable'),
    );
    const response = await POST(post(JSON.stringify({ ids: [7] })));
    expect(response.status).toBe(502);
  });
});
