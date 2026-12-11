import { describe, expect, test } from 'vitest';
import { catalogProduct, option, photo } from '../../test/shop-fixtures';
import type { CatalogProduct, Category } from './catalog';
import { filterChoices, giftHeading, homeViewOf, PAGE_SIZE, parseShopQuery, shopPageOf, shopQueryString, type ShopQuery } from './shop-view';

const base: ShopQuery = { inStock: false, sort: 'new', show: 24 };
const at = (day: number) => new Date(Date.UTC(2026, 10, day));
const priced = (paise: number, over: Partial<CatalogProduct> = {}): CatalogProduct =>
  catalogProduct({
    price: { paise, wasPaise: null, from: false },
    options: [option({ pricePaise: paise })],
    categorySlug: 'rings',
    categoryName: 'Rings',
    publishedAt: at(1),
    occasions: [],
    ...over,
  });
const category = (slug: string, name = slug): Category => ({ id: slug, name, slug, description: null });
const names = (list: CatalogProduct[]) => list.map((one) => one.name);

describe('parseShopQuery', () => {
  test('ignores what it cannot read, leaving the keys out', () => {
    expect(parseShopQuery({ max: 'abc', silver: '99', show: '-5', sort: 'x' })).toEqual({ inStock: false, sort: 'new', show: 24 });
    expect(Object.keys(parseShopQuery({ max: 'abc' }))).toEqual(['inStock', 'sort', 'show']);
  });
  test('the first of a repeated value wins', () => {
    expect(parseShopQuery({ silver: ['80', '60'] }).silver).toBe('80');
  });
  test('show rounds up to whole pages and stops at ten', () => {
    expect(parseShopQuery({ show: '999999' }).show).toBe(240);
    expect(parseShopQuery({ show: '25' }).show).toBe(48);
    expect(parseShopQuery({ show: '48' }).show).toBe(48);
    expect(parseShopQuery({ show: '1.5' }).show).toBe(24);
    expect(parseShopQuery({ show: '0' }).show).toBe(24);
    expect(parseShopQuery({ show: '' }).show).toBe(24);
  });
  test('words longer than 60 are ignored, others kept', () => {
    expect(parseShopQuery({ occasion: 'x'.repeat(500) }).occasion).toBeUndefined();
    expect(parseShopQuery({ occasion: 'Wedding', collection: 'rings', for: 'mother' })).toMatchObject({ occasion: 'Wedding', collection: 'rings', giftFor: 'mother' });
    expect(parseShopQuery({ for: 'y'.repeat(61) }).giftFor).toBeUndefined();
  });
  test('reads every filter', () => {
    expect(parseShopQuery({ silver: '92.5', finish: 'oxidised', min: '500', max: '2,000', stock: '1', sort: 'price-up' })).toEqual({
      inStock: true,
      sort: 'price-up',
      show: 24,
      silver: '92.5',
      finish: 'oxidised',
      minRupees: 500,
    });
    expect(parseShopQuery({ max: '2000', stock: '0', finish: 'gold' })).toEqual({ ...base, maxRupees: 2000 });
  });
  test('swaps a min above the max', () => {
    expect(parseShopQuery({ min: '900', max: '100' })).toMatchObject({ minRupees: 100, maxRupees: 900 });
  });
});

describe('shopQueryString', () => {
  test('is empty when nothing is set', () => {
    expect(shopQueryString(base)).toBe('');
    expect(shopQueryString(parseShopQuery({}))).toBe('');
  });
  test('writes only what is set, in a fixed order', () => {
    expect(shopQueryString(parseShopQuery({ silver: '92.5', show: '48' }))).toBe('silver=92.5&show=48');
    expect(shopQueryString({ ...base, giftFor: 'mother', inStock: true, sort: 'price-down', maxRupees: 10, minRupees: 5, collection: 'rings', occasion: 'Wedding day', finish: 'plain', silver: '80' })).toBe(
      'silver=80&finish=plain&occasion=Wedding+day&collection=rings&min=5&max=10&stock=1&sort=price-down&for=mother',
    );
  });
  test('round-trips', () => {
    const query = parseShopQuery({ occasion: 'A&B = C', show: '72', stock: '1' });
    expect(parseShopQuery(Object.fromEntries(new URLSearchParams(shopQueryString(query))))).toEqual(query);
  });
});

describe('shopPageOf', () => {
  test('filters on silver, finish, occasion and collection', () => {
    const all = [
      priced(100, { name: 'a', purity: '80' }),
      priced(100, { name: 'b', finish: 'oxidised' }),
      priced(100, { name: 'c', occasions: ['Wedding'] }),
      priced(100, { name: 'd', categorySlug: 'chains' }),
    ];
    expect(names(shopPageOf(all, { ...base, silver: '80' }).items)).toEqual(['a']);
    expect(names(shopPageOf(all, { ...base, finish: 'oxidised' }).items)).toEqual(['b']);
    expect(names(shopPageOf(all, { ...base, occasion: 'Wedding' }).items)).toEqual(['c']);
    expect(names(shopPageOf(all, { ...base, collection: 'chains' }).items)).toEqual(['d']);
  });
  test('max keeps a product priced exactly at it and drops one with no price', () => {
    const all = [priced(100000, { name: 'at' }), priced(100100, { name: 'over' }), catalogProduct({ name: 'none', price: null, options: [option({ pricePaise: null })] })];
    expect(names(shopPageOf(all, { ...base, maxRupees: 1000 }).items)).toEqual(['at']);
    expect(names(shopPageOf(all, { ...base, minRupees: 1000 }).items).sort()).toEqual(['at', 'over']);
    expect(shopPageOf(all, base).total).toBe(3);
  });
  test('a range typed the wrong way round finds what is inside it', () => {
    expect(shopPageOf([priced(50000)], parseShopQuery({ min: '900', max: '100' })).total).toBe(1);
  });
  test('stock keeps only products with an option that can be added', () => {
    const all = [
      priced(100, { name: 'in' }),
      priced(100, { name: 'out', options: [option({ maxQuantity: 0 })] }),
      priced(100, { name: 'unpriced', options: [option({ pricePaise: null })] }),
      priced(100, { name: 'mixed', options: [option({ maxQuantity: 0 }), option({ id: 'size:2' })] }),
    ];
    expect(names(shopPageOf(all, { ...base, inStock: true }).items).sort()).toEqual(['in', 'mixed']);
  });
  test('new orders by publishing date, newest first, then name', () => {
    const all = [
      priced(1, { name: 'b', publishedAt: at(2) }),
      priced(1, { name: 'old', publishedAt: at(1) }),
      priced(1, { name: 'a', publishedAt: at(2) }),
      priced(1, { name: 'undated', publishedAt: null }),
      priced(1, { name: 'newest', publishedAt: at(5) }),
    ];
    expect(names(shopPageOf(all, base).items)).toEqual(['newest', 'a', 'b', 'old', 'undated']);
  });
  test('price sorts put unpriced last', () => {
    const all = [
      priced(300, { name: 'c' }),
      catalogProduct({ name: 'none', price: null, options: [option({ pricePaise: null })], publishedAt: at(1) }),
      priced(100, { name: 'a' }),
      priced(200, { name: 'b' }),
    ];
    expect(names(shopPageOf(all, { ...base, sort: 'price-up' }).items)).toEqual(['a', 'b', 'c', 'none']);
    expect(names(shopPageOf(all, { ...base, sort: 'price-down' }).items)).toEqual(['c', 'b', 'a', 'none']);
  });
  test('pages of 24', () => {
    const all = Array.from({ length: 30 }, (_, index) => priced(100, { name: `p${String(index).padStart(2, '0')}` }));
    expect(PAGE_SIZE).toBe(24);
    const page = shopPageOf(all, base);
    expect([page.items.length, page.total, page.more]).toEqual([24, 30, 6]);
    expect(shopPageOf(all, { ...base, show: 48 })).toMatchObject({ total: 30, more: 0 });
    expect(shopPageOf([], base)).toEqual({ items: [], total: 0, more: 0 });
  });
  test('does not change the list it is given', () => {
    const all = [priced(2, { name: 'b' }), priced(1, { name: 'a' })];
    shopPageOf(all, { ...base, sort: 'price-up' });
    expect(names(all)).toEqual(['b', 'a']);
  });
});

describe('filterChoices', () => {
  test('offers only what the products have, in a stable order', () => {
    const choices = filterChoices([
      priced(150000, { purity: '60', finish: 'rose_gold', occasions: ['Wedding', 'Birthday'], categorySlug: 'rings', categoryName: 'Rings' }),
      priced(99950, { purity: '92.5', finish: 'plain', occasions: ['Birthday'], categorySlug: 'anklets', categoryName: 'Anklets' }),
      priced(500, { purity: 'other', finish: 'oxidised', categorySlug: 'rings', categoryName: 'Rings' }),
    ]);
    expect(choices).toEqual({
      silver: ['92.5', '60', 'other'],
      finish: ['plain', 'oxidised', 'rose_gold'],
      occasions: ['Birthday', 'Wedding'],
      collections: [
        { slug: 'anklets', name: 'Anklets' },
        { slug: 'rings', name: 'Rings' },
      ],
      minRupees: 5,
      maxRupees: 1500,
      anySoldOut: false,
    });
  });
  test('rounds the price range outwards and notices sold out products', () => {
    const choices = filterChoices([priced(10050), priced(20001, { options: [option({ maxQuantity: 0 })] })]);
    expect(choices).toMatchObject({ minRupees: 100, maxRupees: 201, anySoldOut: true });
  });
  test('is empty with no products', () => {
    expect(filterChoices([])).toEqual({ silver: [], finish: [], occasions: [], collections: [], minRupees: null, maxRupees: null, anySoldOut: false });
  });
});

describe('homeViewOf', () => {
  test('six newest addable products', () => {
    const all = [
      ...Array.from({ length: 7 }, (_, index) => priced(100, { name: `n${index}`, publishedAt: at(index + 1) })),
      priced(100, { name: 'sold', publishedAt: at(20), options: [option({ maxQuantity: 0 })] }),
    ];
    const view = homeViewOf(all, [], []);
    expect(names(view.newest)).toEqual(['n6', 'n5', 'n4', 'n3', 'n2', 'n1']);
  });
  test('leaves out a shelf with no product under it, keeps the order given', () => {
    const view = homeViewOf([priced(150000), priced(900000)], [], [1000, 2000, 500, 10000]);
    expect(view.shelves).toEqual([2000, 10000]);
  });
  test('a collection with no product still appears, with no photo', () => {
    const withPhoto = photo({ alt: 'Ring' });
    const view = homeViewOf(
      [priced(100, { categorySlug: 'rings', photo: null, publishedAt: at(1) }), priced(100, { categorySlug: 'rings', photo: withPhoto, publishedAt: at(3) })],
      [category('rings'), category('empty')],
      [],
    );
    expect(view.collections).toEqual([
      { category: category('rings'), photo: withPhoto },
      { category: category('empty'), photo: null },
    ]);
  });
  test('lists occasions in use, alphabetically', () => {
    expect(homeViewOf([priced(1, { occasions: ['Wedding', 'Birthday'] }), priced(1, { occasions: ['Birthday'] })], [], []).occasions).toEqual(['Birthday', 'Wedding']);
  });
  test('with no products every list is empty', () => {
    expect(homeViewOf([], [category('rings')], [1000])).toEqual({ newest: [], shelves: [], occasions: [], collections: [{ category: category('rings'), photo: null }] });
    expect(homeViewOf([], [], [])).toEqual({ newest: [], shelves: [], occasions: [], collections: [] });
  });
});

describe('giftHeading', () => {
  test.each([
    ['mother', 'Gifts for your mother'],
    ['Sister', 'Gifts for your sister'],
    ['FRIEND', 'Gifts for your friend'],
    ['myself', 'A gift for yourself'],
    ['someone else', 'All silver'],
    [undefined, 'All silver'],
  ])('%s', (giftFor, heading) => expect(giftHeading(giftFor)).toBe(heading));
});
