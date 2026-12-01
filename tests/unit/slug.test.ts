import { describe, expect, it } from 'vitest';
import { isValidSlug, normalizeSlug } from '@/lib/slug';

describe('isValidSlug', () => {
  it('accepts lowercase alphanumeric slugs with hyphens', () => {
    expect(isValidSlug('widget')).toBe(true);
    expect(isValidSlug('blue-widget-2')).toBe(true);
  });

  it('accepts underscores and percent-encoded UTF-8, as WordPress stores them', () => {
    expect(isValidSlug('t_shirt')).toBe(true);
    expect(isValidSlug('caf%c3%a9')).toBe(true);
  });

  it('rejects empty, uppercase, or malformed values', () => {
    expect(isValidSlug('')).toBe(false);
    expect(isValidSlug('Widget')).toBe(false);
    expect(isValidSlug('widget/../etc')).toBe(false);
    expect(isValidSlug('-widget')).toBe(false);
    expect(isValidSlug('widget-')).toBe(false);
    expect(isValidSlug('widget space')).toBe(false);
    expect(isValidSlug('caf%C3%A9')).toBe(false);
  });
});

describe('normalizeSlug', () => {
  it('keeps a plain slug as it is', () => {
    expect(normalizeSlug('blue-widget-2')).toBe('blue-widget-2');
    expect(normalizeSlug('t_shirt')).toBe('t_shirt');
  });

  it('maps every spelling of a non-ASCII slug to the stored lowercase-hex form', () => {
    expect(normalizeSlug('caf%c3%a9')).toBe('caf%c3%a9');
    expect(normalizeSlug('caf%C3%A9')).toBe('caf%c3%a9');
    expect(normalizeSlug('café')).toBe('caf%c3%a9');
    expect(normalizeSlug('кофе')).toBe('%d0%ba%d0%be%d1%84%d0%b5');
    expect(normalizeSlug('%D0%9A%D0%BE%D1%84%D0%B5')).toBe('%d0%ba%d0%be%d1%84%d0%b5');
  });

  it('lowercases like sanitize_title', () => {
    expect(normalizeSlug('Blue-Widget')).toBe('blue-widget');
  });

  it.each([
    '',
    'widget/../etc',
    '..',
    'widget%2f..%2fetc',
    'widget%20space',
    'widget%00',
    '%e0%a4%a',
    '%ff%fe',
    '-widget',
    'widget-',
    'a.b',
    'a'.repeat(201),
  ])('rejects %j', (value) => {
    expect(normalizeSlug(value)).toBeNull();
  });
});
