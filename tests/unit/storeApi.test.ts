import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import storeApiProducts from '../fixtures/store-api-products.json';
import { fromMinorUnits, getDisplayPrices, withDisplayPrices } from '@/lib/woocommerce/store-api';
import type { Product } from '@/lib/types';

const ENV = {
  WOOCOMMERCE_STORE_URL: 'https://store.example.com',
  WOOCOMMERCE_CONSUMER_KEY: 'ck_test',
  WOOCOMMERCE_CONSUMER_SECRET: 'cs_test',
};

function respond(body: unknown, ok = true) {
  const fetchMock = vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 503, json: async () => body });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('fromMinorUnits', () => {
  it('turns minor units into a decimal string without floating point', () => {
    expect(fromMinorUnits('1105', 2)).toBe('11.05');
    expect(fromMinorUnits('5', 2)).toBe('0.05');
    expect(fromMinorUnits('550', 0)).toBe('550');
    expect(fromMinorUnits('123456789012345678', 3)).toBe('123456789012345.678');
  });

  it('refuses anything that is not a whole number of minor units', () => {
    expect(fromMinorUnits('', 2)).toBeNull();
    expect(fromMinorUnits('-100', 2)).toBeNull();
    expect(fromMinorUnits('10.5', 2)).toBeNull();
    expect(fromMinorUnits('100', -1)).toBeNull();
    expect(fromMinorUnits(100 as unknown as string, 2)).toBeNull();
  });
});

describe('getDisplayPrices', () => {
  beforeEach(() => {
    Object.assign(process.env, ENV);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads the prices the shop displays from the public Store API, without credentials', async () => {
    const fetchMock = respond(storeApiProducts);

    const prices = await getDisplayPrices([7, 8, 9]);

    expect(prices.get(7)).toEqual({ price: '12.00', regularPrice: '12.00', salePrice: '12.00' });
    expect(prices.get(8)).toEqual({ price: '24.00', regularPrice: '30.00', salePrice: '24.00' });
    expect(prices.get(9)).toEqual({ price: '550', regularPrice: '550', salePrice: '550' });

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe(
      'https://store.example.com/wp-json/wc/store/v1/products?include=7%2C8%2C9&per_page=3',
    );
    expect(JSON.stringify(init.headers ?? {})).not.toContain('Authorization');
  });

  it('can skip the fetch cache', async () => {
    const fetchMock = respond([]);
    await getDisplayPrices([7], { fresh: true });
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).cache).toBe('no-store');
  });

  it('gives no prices when the Store API is unavailable or answers something else', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    respond({}, false);
    expect((await getDisplayPrices([7])).size).toBe(0);
    respond({ code: 'rest_no_route' });
    expect((await getDisplayPrices([7])).size).toBe(0);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect((await getDisplayPrices([7])).size).toBe(0);
    respond([{ id: 7, prices: { price: 'lots', regular_price: '1', sale_price: '1', currency_minor_unit: 2 } }, null]);
    expect((await getDisplayPrices([7])).size).toBe(0);
  });

  it('makes no request without ids', async () => {
    const fetchMock = respond([]);
    expect((await getDisplayPrices([])).size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('withDisplayPrices', () => {
  const base = {
    id: 8,
    price: '20.00',
    regularPrice: '25.00',
    salePrice: '20.00',
    onSale: true,
  } as Product;

  it('replaces the REST prices with the displayed ones', () => {
    const [product] = withDisplayPrices(
      [base],
      new Map([[8, { price: '24.00', regularPrice: '30.00', salePrice: '24.00' }]]),
    );
    expect(product).toMatchObject({ price: '24.00', regularPrice: '30.00', salePrice: '24.00' });
  });

  it('keeps a product with no Store API entry, and keeps "no price" and "not on sale" as they are', () => {
    const display = new Map([
      [8, { price: '24.00', regularPrice: '24.00', salePrice: '24.00' }],
      [9, { price: '0.00', regularPrice: '0.00', salePrice: '0.00' }],
    ]);
    const [notOnSale, noPrice, missing] = withDisplayPrices(
      [
        { ...base, onSale: false, salePrice: null },
        { ...base, id: 9, price: '', regularPrice: '', salePrice: null, onSale: false },
        { ...base, id: 10 },
      ],
      display,
    );
    expect(notOnSale).toMatchObject({ price: '24.00', salePrice: null });
    expect(noPrice).toMatchObject({ price: '', regularPrice: '' });
    expect(missing).toEqual({ ...base, id: 10 });
  });
});
