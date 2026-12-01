import { afterEach, describe, expect, it } from 'vitest';
import { decodeEntities, formatPrice, getMoneyFormat, resolveMoneyFormat } from '@/lib/format';

describe('formatPrice', () => {
  it('formats a numeric price string as US dollars by default', () => {
    expect(formatPrice('12.5')).toBe('$12.50');
    expect(formatPrice('1234')).toBe('$1,234.00');
  });

  it('returns the raw value when it is not a number', () => {
    expect(formatPrice('call for price')).toBe('call for price');
  });

  it('formats a blank price as an empty string, not as zero', () => {
    expect(formatPrice('')).toBe('');
    expect(formatPrice('  ')).toBe('');
    expect(formatPrice('0')).toBe('$0.00');
  });

  it("uses the given currency and locale's symbol, separators and decimals", () => {
    expect(formatPrice('1234.5', { currency: 'EUR', locale: 'de-DE' })).toBe('1.234,50\u00a0€');
    expect(formatPrice('1234.5', { currency: 'GBP', locale: 'en-GB' })).toBe('£1,234.50');
    expect(formatPrice('1500', { currency: 'JPY', locale: 'ja-JP' })).toBe('￥1,500');
  });
});

describe('money format config', () => {
  const saved = {
    currency: process.env.NEXT_PUBLIC_STORE_CURRENCY,
    locale: process.env.NEXT_PUBLIC_STORE_LOCALE,
  };

  afterEach(() => {
    if (saved.currency === undefined) delete process.env.NEXT_PUBLIC_STORE_CURRENCY;
    else process.env.NEXT_PUBLIC_STORE_CURRENCY = saved.currency;
    if (saved.locale === undefined) delete process.env.NEXT_PUBLIC_STORE_LOCALE;
    else process.env.NEXT_PUBLIC_STORE_LOCALE = saved.locale;
  });

  it('defaults to US dollars in en-US', () => {
    delete process.env.NEXT_PUBLIC_STORE_CURRENCY;
    delete process.env.NEXT_PUBLIC_STORE_LOCALE;
    expect(getMoneyFormat()).toEqual({ currency: 'USD', locale: 'en-US' });
  });

  it('reads the store currency and locale from the environment', () => {
    process.env.NEXT_PUBLIC_STORE_CURRENCY = 'eur';
    process.env.NEXT_PUBLIC_STORE_LOCALE = 'fr-fr';
    expect(getMoneyFormat()).toEqual({ currency: 'EUR', locale: 'fr-FR' });
    expect(formatPrice('9.9')).toBe('9,90\u00a0€');
  });

  it('falls back field by field when the config is malformed', () => {
    expect(resolveMoneyFormat('euro', 'de-DE')).toEqual({ currency: 'USD', locale: 'de-DE' });
    expect(resolveMoneyFormat('GBP', 'not a locale!')).toEqual({ currency: 'GBP', locale: 'en-US' });
    expect(resolveMoneyFormat(undefined, undefined)).toEqual({ currency: 'USD', locale: 'en-US' });
  });
});

describe('decodeEntities', () => {
  it('decodes named entities WordPress stores in names', () => {
    expect(decodeEntities('Salt &amp; Pepper')).toBe('Salt & Pepper');
    expect(decodeEntities('Tea &AMP; Cakes')).toBe('Tea & Cakes');
  });

  it('decodes decimal and hex numeric entities', () => {
    expect(decodeEntities('Caf&#233;')).toBe('Café');
    expect(decodeEntities('Caf&#xE9;')).toBe('Café');
    expect(decodeEntities('Caf&#XE9;')).toBe('Café');
  });

  it('leaves unknown or out-of-range entities untouched', () => {
    expect(decodeEntities('&bogus;')).toBe('&bogus;');
    expect(decodeEntities('&#0;')).toBe('&#0;');
    expect(decodeEntities('&#x110000;')).toBe('&#x110000;');
  });
});
