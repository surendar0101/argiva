import { describe, expect, test } from 'vitest';
import { shopQueryString, type ShopQuery } from '../../lib/shop-view';
import { appliedFilters } from './applied-filters';

const base: ShopQuery = { inStock: false, sort: 'new', show: 24 };

describe('appliedFilters', () => {
  const choices = { collections: [{ slug: 'rings', name: 'Rings' }] };
  test('lists each filter in force with the address that removes only it, and puts show back', () => {
    const query: ShopQuery = { ...base, show: 48, silver: '92.5', finish: 'plain', maxRupees: 1000, collection: 'rings', giftFor: 'mother', inStock: true };
    const applied = appliedFilters(query, choices.collections);
    expect(applied.map((one) => one.label)).toEqual(['92.5% silver', 'Plain', 'Rings', 'Up to ₹1,000', 'In stock only']);
    expect(shopQueryString(applied[0]!.without)).toBe('finish=plain&collection=rings&max=1000&stock=1&for=mother');
  });
  test('a filter the list has no choice for can still be removed', () => {
    const applied = appliedFilters({ ...base, occasion: 'Gone', collection: 'old' }, []);
    expect(applied.map((one) => one.label)).toEqual(['Gone', 'old']);
  });
  test('a range reads as one chip', () => {
    expect(appliedFilters({ ...base, minRupees: 500, maxRupees: 900 }, []).map((one) => one.label)).toEqual(['₹500 to ₹900']);
  });
});
