import { describe, expect, it } from 'vitest';
import { clampQuantity, MAX_LINE_QUANTITY, sanitizeCartItems } from '@/lib/cart/validate';

const line = {
  productId: 1,
  slug: 'widget',
  name: 'Widget',
  priceAtAdd: '9.99',
  image: { src: 'https://store.example.com/w.jpg', alt: 'Widget photo' },
  quantity: 2,
};

describe('clampQuantity', () => {
  it('floors to a whole number between 1 and the maximum', () => {
    expect(clampQuantity(2.9)).toBe(2);
    expect(clampQuantity(0)).toBe(1);
    expect(clampQuantity(-4)).toBe(1);
    expect(clampQuantity(Number.NaN)).toBe(1);
    expect(clampQuantity(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampQuantity(MAX_LINE_QUANTITY + 1)).toBe(MAX_LINE_QUANTITY);
    expect(clampQuantity(1e21)).toBe(MAX_LINE_QUANTITY);
  });
});

describe('sanitizeCartItems', () => {
  it('keeps a line limit and clamps the stored quantity to it', () => {
    expect(sanitizeCartItems([{ ...line, quantity: 5, maxQuantity: 3 }])).toEqual([
      { ...line, quantity: 3, maxQuantity: 3 },
    ]);
  });

  it.each([0, -1, 2.5, '3', MAX_LINE_QUANTITY + 1])('ignores an unusable line limit %s', (maxQuantity) => {
    const [item] = sanitizeCartItems([{ ...line, maxQuantity }]);
    expect(item).toEqual(line);
    expect(item).not.toHaveProperty('maxQuantity');
  });

  it('keeps well-formed lines unchanged', () => {
    expect(sanitizeCartItems([line])).toEqual([line]);
  });

  it('returns an empty cart for anything that is not a list', () => {
    expect(sanitizeCartItems(undefined)).toEqual([]);
    expect(sanitizeCartItems(null)).toEqual([]);
    expect(sanitizeCartItems('[]')).toEqual([]);
    expect(sanitizeCartItems({ 0: line })).toEqual([]);
  });

  it.each([
    ['a non-object line', 'widget'],
    ['a string product id', { ...line, productId: '1' }],
    ['a fractional product id', { ...line, productId: 1.5 }],
    ['a zero product id', { ...line, productId: 0 }],
    ['a missing slug', { ...line, slug: undefined }],
    ['a blank name', { ...line, name: '   ' }],
    ['an over-long name', { ...line, name: 'x'.repeat(601) }],
    ['a non-numeric price', { ...line, priceAtAdd: 'NaN' }],
    ['a negative price', { ...line, priceAtAdd: '-5' }],
    ['a string quantity', { ...line, quantity: '3' }],
    ['a NaN quantity', { ...line, quantity: Number.NaN }],
  ])('drops %s', (_label, raw) => {
    expect(sanitizeCartItems([raw, { ...line, productId: 9 }])).toEqual([
      { ...line, productId: 9 },
    ]);
  });

  it('clamps quantities into range', () => {
    expect(sanitizeCartItems([{ ...line, quantity: 1e21 }])[0]?.quantity).toBe(
      MAX_LINE_QUANTITY,
    );
    expect(sanitizeCartItems([{ ...line, quantity: -2 }])[0]?.quantity).toBe(1);
  });

  it('merges repeated product ids into one capped line', () => {
    expect(
      sanitizeCartItems([
        { ...line, quantity: 60 },
        { ...line, quantity: 60 },
      ]),
    ).toEqual([{ ...line, quantity: MAX_LINE_QUANTITY }]);
  });

  it.each([
    ['a javascript: URL', 'javascript:alert(1)'],
    ['a data: URL', 'data:image/svg+xml,<svg/>'],
    ['a plain http URL', 'http://store.example.com/w.jpg'],
    ['a protocol-relative URL', '//evil.example/w.jpg'],
    ['a relative path without a leading slash', 'w.jpg'],
  ])('replaces an image with %s by the placeholder', (_label, src) => {
    expect(
      sanitizeCartItems([{ ...line, image: { src, alt: 'x' } }])[0]?.image,
    ).toBeNull();
  });

  it('keeps root-relative images and drops images without alt text', () => {
    expect(
      sanitizeCartItems([
        { ...line, image: { src: '/placeholder-product.svg', alt: '' } },
      ])[0]?.image,
    ).toEqual({ src: '/placeholder-product.svg', alt: '' });
    expect(
      sanitizeCartItems([{ ...line, image: { src: '/w.jpg' } }])[0]?.image,
    ).toBeNull();
    expect(sanitizeCartItems([{ ...line, image: null }])[0]?.image).toBeNull();
  });
});
