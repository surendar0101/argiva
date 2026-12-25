import { describe, expect, it } from 'vitest';
import { addressOf } from './query';
import { readView } from './read-view';

const category = '0191f9a0-0000-7000-8000-000000000001';

describe('the address of the list', () => {
  it('is the plain list when it says nothing', () => {
    expect(readView({}, undefined, true)).toEqual({ q: '', chip: 'all', sort: 'changed', categoryIds: [], silver: [], noPhoto: false });
    expect(addressOf(readView({}, undefined, true))).toBe('/admin/products');
  });

  it('holds the search, the chip, the sort and the filters, and reads them back', () => {
    const view = {
      q: 'toe ring',
      chip: 'low_stock' as const,
      sort: 'price' as const,
      categoryIds: [category],
      silver: [{ purity: '92.5' as const, finish: 'plain' as const }],
      method: 'calculator' as const,
      noPhoto: true,
    };
    const params = new URL(addressOf(view), 'http://x').searchParams;
    const read = readView(Object.fromEntries([...new Set(params.keys())].map((key) => [key, params.getAll(key)])), undefined, true);
    expect(read).toEqual(view);
  });

  it.each([
    ['draft', 'draft'],
    ['published', 'live'],
    ['waiting_price', 'needs_price'],
    ['low_stock', 'low_stock'],
    ['archived', 'archived'],
  ])('still understands the old ?filter=%s', (filter, chip) => {
    expect(readView({ filter }, undefined, true).chip).toBe(chip);
  });

  it('still understands the old ?search=, and prefers the new names', () => {
    expect(readView({ search: ' kada ' }, undefined, true).q).toBe('kada');
    expect(readView({ search: 'old', q: 'new', filter: 'draft', chip: 'live' }, undefined, true)).toMatchObject({ q: 'new', chip: 'live' });
  });

  it('takes the sort remembered on this device, unless the address names one', () => {
    expect(readView({}, 'name', true).sort).toBe('name');
    expect(readView({ sort: 'stock' }, 'name', true).sort).toBe('stock');
    expect(readView({}, 'nonsense', true).sort).toBe('changed');
  });

  it('drops what it cannot use, so a mistyped address still shows the list', () => {
    const view = readView({ q: 'a\u0000b'.padEnd(200, 'x'), chip: 'nope', category: ['x', category], silver: ['92.5:plain', 'zz'], method: 'x' }, undefined, true);
    expect(view).toMatchObject({ chip: 'all', categoryIds: [category], silver: [{ purity: '92.5', finish: 'plain' }] });
    expect(view.q).toHaveLength(80);
    expect(view.q).not.toContain('\u0000');
    expect(view.method).toBeUndefined();
  });

  it('gives a role that may not set prices the plain list for Waiting', () => {
    expect(readView({ chip: 'waiting' }, undefined, false).chip).toBe('all');
    expect(readView({ chip: 'waiting' }, undefined, true).chip).toBe('waiting');
  });
});
