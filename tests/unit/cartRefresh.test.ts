import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyCartRefresh,
  describeCartChange,
  fetchCartSnapshot,
  parseRefreshIds,
  type CartSnapshot,
} from '@/lib/cart/refresh';
import { refreshCart, useCartStore } from '@/lib/cart/store';
import type { CartItem } from '@/lib/types';

const mug: CartItem = {
  productId: 7,
  slug: 'mug',
  name: 'Mug',
  priceAtAdd: '8.00',
  image: null,
  quantity: 3,
};

const fresh = (over: Partial<CartSnapshot[number]> = {}): CartSnapshot[number] => ({
  price: '8',
  stockStatus: 'instock',
  purchasable: true,
  maxQuantity: null,
  ...over,
});

describe('applyCartRefresh', () => {
  it('keeps a line that has not changed, and reports nothing', () => {
    const result = applyCartRefresh([mug], { 7: fresh() });
    expect(result.items).toEqual([mug]);
    expect(result.changes).toEqual([]);
  });

  it('takes the store price when it changed', () => {
    const result = applyCartRefresh([mug], { 7: fresh({ price: '9.50' }) });
    expect(result.items[0]?.priceAtAdd).toBe('9.50');
    expect(result.changes).toEqual([
      { kind: 'price', productId: 7, name: 'Mug', from: '8.00', to: '9.50' },
    ]);
  });

  it('cuts the quantity to the stock on hand and keeps the new limit', () => {
    const result = applyCartRefresh([mug], { 7: fresh({ maxQuantity: 2 }) });
    expect(result.items[0]).toMatchObject({ quantity: 2, maxQuantity: 2 });
    expect(result.changes).toEqual([
      { kind: 'quantity', productId: 7, name: 'Mug', from: 3, to: 2 },
    ]);
  });

  it('drops a stale limit silently when the store no longer has one', () => {
    const result = applyCartRefresh([{ ...mug, maxQuantity: 5 }], { 7: fresh() });
    expect(result.items[0]).not.toHaveProperty('maxQuantity');
    expect(result.changes).toEqual([]);
  });

  it('removes lines the store will no longer sell', () => {
    const lines = [1, 2, 3, 4].map((productId) => ({ ...mug, productId, name: `P${productId}` }));
    const result = applyCartRefresh(lines, {
      1: fresh({ stockStatus: 'outofstock' }),
      2: fresh({ purchasable: false }),
      3: fresh({ price: '' }),
      // 4 is missing: deleted, unpublished or private.
    });
    expect(result.items).toEqual([]);
    expect(result.changes.map((change) => [change.kind, change.productId])).toEqual([
      ['removed', 1],
      ['removed', 2],
      ['removed', 3],
      ['removed', 4],
    ]);
  });

  it('keeps a line on backorder', () => {
    const result = applyCartRefresh([mug], { 7: fresh({ stockStatus: 'onbackorder' }) });
    expect(result.items).toEqual([mug]);
  });

  it('leaves a line alone when the snapshot was not asked about it', () => {
    const cup: CartItem = { ...mug, productId: 8, name: 'Cup' };
    const result = applyCartRefresh(
      [mug, cup],
      { 7: fresh({ price: '9.50' }) },
      new Set([7]),
    );
    expect(result.items).toEqual([{ ...mug, priceAtAdd: '9.50' }, cup]);
    expect(result.changes.map((change) => [change.kind, change.productId])).toEqual([
      ['price', 7],
    ]);
  });
});

describe('describeCartChange', () => {
  it('words each kind of change for the shopper', () => {
    expect(
      describeCartChange({ kind: 'price', productId: 7, name: 'Mug', from: '8.00', to: '9.50' }),
    ).toBe('The price of Mug changed from $8.00 to $9.50.');
    expect(describeCartChange({ kind: 'quantity', productId: 7, name: 'Mug', from: 3, to: 2 })).toBe(
      'Only 2 of Mug can be ordered, so your cart now holds 2.',
    );
    expect(describeCartChange({ kind: 'removed', productId: 7, name: 'Mug' })).toBe(
      'Mug is no longer available and was removed from your cart.',
    );
  });
});

describe('parseRefreshIds', () => {
  it('accepts a list of distinct positive product ids', () => {
    expect(parseRefreshIds({ ids: [7, 8, 7] })).toEqual([7, 8]);
    expect(parseRefreshIds({ ids: [] })).toEqual([]);
  });

  it('refuses anything else', () => {
    expect(parseRefreshIds(null)).toBeNull();
    expect(parseRefreshIds({ ids: '7' })).toBeNull();
    expect(parseRefreshIds({ ids: [0] })).toBeNull();
    expect(parseRefreshIds({ ids: [1.5] })).toBeNull();
    expect(parseRefreshIds({ ids: Array.from({ length: 101 }, (_, i) => i + 1) })).toBeNull();
  });
});

describe('fetchCartSnapshot', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts the ids and returns the snapshot', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ products: { 7: fresh({ price: '9' }) } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchCartSnapshot([7])).toEqual({ 7: fresh({ price: '9' }) });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/cart/refresh');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ ids: [7] });
  });

  it('returns null when the check cannot be made', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));
    expect(await fetchCartSnapshot([7])).toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect(await fetchCartSnapshot([7])).toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
    expect(await fetchCartSnapshot([7])).toBeNull();
  });
});

describe('refreshCart', () => {
  beforeEach(() => {
    useCartStore.setState({ items: [mug], cartChanges: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('applies the store snapshot to the cart and records what changed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ products: { 7: fresh({ price: '9.50' }) } }),
      }),
    );

    const changes = await refreshCart();
    expect(changes).toHaveLength(1);
    expect(useCartStore.getState().items[0]?.priceAtAdd).toBe('9.50');
    expect(useCartStore.getState().cartChanges).toEqual(changes);

    useCartStore.getState().dismissCartChanges();
    expect(useCartStore.getState().cartChanges).toEqual([]);
  });

  it('leaves the cart alone when the store cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect(await refreshCart()).toBeNull();
    expect(useCartStore.getState().items).toEqual([mug]);
  });

  it('asks in batches the REST API can answer', async () => {
    const many = Array.from({ length: 150 }, (_, i) => ({ ...mug, productId: i + 1 }));
    useCartStore.setState({ items: many });
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
      const { ids } = JSON.parse(init.body as string) as { ids: number[] };
      return {
        ok: true,
        json: async () => ({ products: Object.fromEntries(ids.map((id) => [id, fresh()])) }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await refreshCart()).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(useCartStore.getState().items).toHaveLength(150);
  });

  it('keeps a line added while the check was in flight', async () => {
    const cup: CartItem = { ...mug, productId: 8, name: 'Cup' };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => {
        // The shopper adds a product before the store answers for the mug.
        useCartStore.setState({ items: [mug, cup] });
        return { ok: true, json: async () => ({ products: { 7: fresh() } }) };
      }),
    );

    expect(await refreshCart()).toEqual([]);
    expect(useCartStore.getState().items).toEqual([mug, cup]);
  });

  it('does not call the store for an empty cart', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    useCartStore.setState({ items: [] });
    expect(await refreshCart()).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
