import type { PriceInput } from '@argiva/pricing';
import { describe, expect, it } from 'vitest';
import type { Offer } from './offers';
import { savedPriceFrom, type SavedPrice } from './products';
import {
  buyBarState, canAdd, chooseLabel, isPieceOption, onlyOneLikeThis, priceForDisplay, priceToShow, quickAdd, shopOptions, shopPrice, startingChoice, type ShopOption, type ShopRow,
} from './shop';

const saved = (typed: number): SavedPrice => {
  const input: PriceInput = {
    method: 'piece_rate',
    typedPricePaise: typed,
    rounding: { stepPaise: 100, mode: 'nearest' },
    gst: { enabled: false, rateBasisPoints: 300 },
  };
  const priced = savedPriceFrom(input);
  if (!priced.ok) throw new Error(priced.reason);
  return priced.price;
};
const TODAY = '2026-12-11';
const running = (priceBeforeGstPaise: number): Offer => ({ priceBeforeGstPaise, startsOn: null, endsOn: null });
const size = (id: string, over: Partial<ShopRow['sizes'][number]> = {}): ShopRow['sizes'][number] => ({
  id, label: '10 in', quantity: 3, weightCentigrams: null, price: saved(80000), offer: null, ...over,
});
const piece = (id: string, sizeId: string, over: Partial<ShopRow['pieces'][number]> = {}): ShopRow['pieces'][number] => ({
  id, sizeId, code: 'SK-1-2', state: 'available', weightCentigrams: 1250, price: saved(80000), offer: null, ...over,
});
const row = (over: Partial<ShopRow>): ShopRow => ({ tracking: 'count', showWeight: false, offer: null, sizes: [], pieces: [], ...over });
const opt = (over: Partial<ShopOption>): ShopOption => ({
  id: 'size:a', label: 'x', pricePaise: 80000, wasPaise: null, weightCentigrams: null, maxQuantity: 1, ...over,
});

describe('shopOptions by count', () => {
  it('gives one option per size, in order, with the quantity', () => {
    const options = shopOptions(row({ sizes: [size('a', { quantity: 5 }), size('b', { label: null, quantity: 0 })] }), TODAY);
    expect(options.map((o) => [o.id, o.label, o.maxQuantity, o.pricePaise])).toEqual([
      ['size:a', '10 in', 5, 80000],
      ['size:b', 'One size', 0, 80000],
    ]);
  });
  it('shows weight only when asked', () => {
    const sizes = [size('a', { weightCentigrams: 1200 })];
    expect(shopOptions(row({ sizes }), TODAY)[0]?.weightCentigrams).toBeNull();
    expect(shopOptions(row({ sizes, showWeight: true }), TODAY)[0]?.weightCentigrams).toBe(1200);
  });
  it('has no price for a size without one', () => {
    expect(shopOptions(row({ sizes: [size('a', { price: null })] }), TODAY)[0]?.pricePaise).toBeNull();
  });
});

describe('shopOptions by piece', () => {
  const base = { tracking: 'piece' as const, sizes: [size('a'), size('b', { label: '12 in' })] };
  it('lists available pieces with weight or code, leaving the rest out', () => {
    const pieces = [
      piece('p1', 'a'),
      piece('p2', 'a', { state: 'sold' }),
      piece('p3', 'a', { state: 'withdrawn' }),
      piece('p4', 'a', { state: 'waiting_price', price: null }),
      piece('p5', 'b', { weightCentigrams: 1205, code: 'SK-1-9' }),
    ];
    const withWeight = shopOptions(row({ ...base, pieces, showWeight: true }), TODAY);
    expect(withWeight.map((o) => [o.id, o.label, o.maxQuantity])).toEqual([
      ['piece:p1', '10 in, 12.5 g', 1],
      ['piece:p5', '12 in, 12.05 g', 1],
    ]);
    const without = shopOptions(row({ ...base, pieces }), TODAY);
    expect(without.map((o) => [o.label, o.weightCentigrams])).toEqual([
      ['10 in, SK-1-2', null],
      ['12 in, SK-1-9', null],
    ]);
  });
  it('formats whole grams without a trailing zero', () => {
    const [o] = shopOptions(row({ ...base, pieces: [piece('p1', 'a', { weightCentigrams: 1200 })], showWeight: true }), TODAY);
    expect(o?.label).toBe('10 in, 12 g');
  });
  it('gives a size with no available piece one sold-out option', () => {
    const options = shopOptions(row({ ...base, pieces: [piece('p1', 'a'), piece('p2', 'b', { state: 'sold' })] }), TODAY);
    expect(options.map((o) => [o.id, o.maxQuantity])).toEqual([['piece:p1', 1], ['size:b', 0]]);
  });
  it('keeps pieces under their size place', () => {
    const options = shopOptions(row({ ...base, pieces: [piece('p2', 'b'), piece('p1', 'a'), piece('p3', 'a')] }), TODAY);
    expect(options.map((o) => o.id)).toEqual(['piece:p1', 'piece:p3', 'piece:p2']);
  });
  it('lists an available piece with no price, not addable', () => {
    const [o] = shopOptions(row({ ...base, pieces: [piece('p1', 'a', { price: null })] }), TODAY);
    expect(o?.pricePaise).toBeNull();
    expect(canAdd(o as ShopOption)).toBe(false);
  });
});

describe('offers', () => {
  it('shows a running offer with the normal price as was', () => {
    const [o] = shopOptions(row({ sizes: [size('a', { offer: running(70000) })] }), TODAY);
    expect([o?.pricePaise, o?.wasPaise]).toEqual([70000, 80000]);
  });
  it('uses the product offer for a piece', () => {
    const [o] = shopOptions(row({ tracking: 'piece', offer: running(70000), sizes: [size('a')], pieces: [piece('p1', 'a')] }), TODAY);
    expect([o?.pricePaise, o?.wasPaise]).toEqual([70000, 80000]);
  });
  it('ignores an ended offer', () => {
    const ended: Offer = { priceBeforeGstPaise: 70000, startsOn: null, endsOn: '2026-12-01' };
    const [o] = shopOptions(row({ sizes: [size('a', { offer: ended })] }), TODAY);
    expect([o?.pricePaise, o?.wasPaise]).toEqual([80000, null]);
  });
  it('ignores a not-lower offer', () => {
    const [o] = shopOptions(row({ sizes: [size('a', { offer: running(90000) })] }), TODAY);
    expect([o?.pricePaise, o?.wasPaise]).toEqual([80000, null]);
  });
});

describe('canAdd', () => {
  it('needs a price and stock', () => {
    expect(canAdd(opt({}))).toBe(true);
    expect(canAdd(opt({ pricePaise: null }))).toBe(false);
    expect(canAdd(opt({ maxQuantity: 0 }))).toBe(false);
  });
});

describe('shopPrice', () => {
  it('is the lowest addable, with from only when prices differ', () => {
    expect(shopPrice([opt({ pricePaise: 90000 }), opt({ pricePaise: 70000, wasPaise: 80000 })])).toEqual({
      paise: 70000, wasPaise: 80000, from: true,
    });
    expect(shopPrice([opt({ pricePaise: 90000 }), opt({ pricePaise: 90000 })])).toEqual({ paise: 90000, wasPaise: null, from: false });
  });
  it('ignores options that cannot be added while one can', () => {
    expect(shopPrice([opt({ pricePaise: 50000, maxQuantity: 0 }), opt({ pricePaise: 90000 })])).toEqual({
      paise: 90000, wasPaise: null, from: false,
    });
  });
  it('falls back to the lowest known price when none can be added', () => {
    expect(shopPrice([opt({ pricePaise: 50000, maxQuantity: 0 }), opt({ pricePaise: 90000, maxQuantity: 0 })])).toEqual({
      paise: 50000, wasPaise: null, from: false,
    });
  });
  it('is null when nothing is priced', () => {
    expect(shopPrice([opt({ pricePaise: null })])).toBeNull();
    expect(shopPrice([])).toBeNull();
  });
});

describe('empty', () => {
  it('has no options and no price', () => {
    expect(shopOptions(row({}), TODAY)).toEqual([]);
    expect(shopOptions(row({ tracking: 'piece' }), TODAY)).toEqual([]);
  });
});

describe('quickAdd', () => {
  it('is none when nothing can be added', () => {
    expect(quickAdd([])).toEqual({ kind: 'none' });
    expect(quickAdd([opt({ maxQuantity: 0 }), opt({ id: 'size:b', pricePaise: null })])).toEqual({ kind: 'none' });
  });

  it('is the one addable option, even beside sold-out ones', () => {
    const only = opt({ id: 'size:b' });
    expect(quickAdd([opt({ maxQuantity: 0 }), only])).toEqual({ kind: 'one', option: only });
  });

  it('asks to choose when two or more can be added, listing sold-out ones too', () => {
    const options = [opt({ id: 'size:a' }), opt({ id: 'size:b', maxQuantity: 0 }), opt({ id: 'size:c' })];
    expect(quickAdd(options)).toEqual({ kind: 'choose', options });
  });
});

const oPiece = (id: string, maxQuantity: number, over: Partial<ShopOption> = {}): ShopOption =>
  opt({ id: `piece:${id}`, maxQuantity, ...over });
const oSize = (id: string, maxQuantity: number, over: Partial<ShopOption> = {}): ShopOption =>
  opt({ id: `size:${id}`, maxQuantity, ...over });

describe('onlyOneLikeThis', () => {
  it('is true only for a sold-by-piece product with exactly one addable option', () => {
    expect(onlyOneLikeThis([oPiece('a', 1), oPiece('b', 0)])).toBe(true);
    expect(onlyOneLikeThis([oPiece('a', 1), oPiece('b', 1)])).toBe(false);
    expect(onlyOneLikeThis([oPiece('a', 0)])).toBe(false);
    expect(onlyOneLikeThis([oSize('s', 1)])).toBe(false);
    expect(onlyOneLikeThis([oPiece('a', 1, { pricePaise: null })])).toBe(false);
    expect(onlyOneLikeThis([oPiece('a', 1), oSize('s', 0)])).toBe(true);
    expect(onlyOneLikeThis([oPiece('a', 1), oSize('s', 3)])).toBe(false);
    expect(onlyOneLikeThis([])).toBe(false);
  });
});

describe('startingChoice', () => {
  it('chooses only when there is exactly one addable option', () => {
    expect(startingChoice([oSize('s', 5)])?.id).toBe('size:s');
    expect(startingChoice([oSize('s', 5), oSize('m', 5)])).toBeNull();
    expect(startingChoice([oSize('s', 0), oSize('m', 5)])?.id).toBe('size:m');
    expect(startingChoice([])).toBeNull();
  });
});

describe('chooseLabel', () => {
  const piece = (id: string): ShopOption => ({ ...oSize('s', 1), id: `piece:${id}` });
  it('asks for a piece when every option is a piece, else a size', () => {
    expect(chooseLabel([piece('a'), piece('b')])).toBe('Choose a piece');
    expect(chooseLabel([oSize('s', 1), oSize('m', 1)])).toBe('Choose a size');
    expect(chooseLabel([oSize('s', 1), piece('a')])).toBe('Choose a size');
    expect(chooseLabel([])).toBe('Choose a size');
  });
  it('is what the bar says when it asks', () => {
    expect(buyBarState([piece('a'), piece('b')], null)).toEqual({ label: 'Choose a piece', action: 'choose' });
  });
});

describe('buyBarState', () => {
  it('says what the bar does', () => {
    expect(buyBarState([oSize('s', 5), oSize('m', 5)], null)).toEqual({ label: 'Choose a size', action: 'choose' });
    expect(buyBarState([oSize('s', 0)], null)).toEqual({ label: 'Sold out', action: 'none' });
    expect(buyBarState([oSize('s', 5, { pricePaise: null })], null)).toEqual({ label: 'Price unavailable', action: 'none' });
    expect(buyBarState([oSize('s', 5)], null)).toEqual({ label: 'Add to bag', action: 'add' });
    expect(buyBarState([oSize('s', 5), oSize('m', 5)], oSize('m', 5))).toEqual({ label: 'Add to bag', action: 'add' });
    expect(buyBarState([], null).action).toBe('none');
  });
  it('never adds a chosen option that cannot be added', () => {
    const soldOut = oSize('s', 0);
    expect(buyBarState([soldOut, oSize('m', 5), oSize('l', 5)], soldOut).action).toBe('choose');
  });
});

describe('priceToShow', () => {
  it('shows the chosen price, else "from" across addable options, else nothing', () => {
    const a = oSize('s', 5, { pricePaise: 100 });
    const b = oSize('m', 5, { pricePaise: 200, wasPaise: 250 });
    expect(priceToShow([a, b], null)).toEqual({ paise: 100, wasPaise: null, from: true });
    expect(priceToShow([a, b], b)).toEqual({ paise: 200, wasPaise: 250, from: false });
    expect(priceToShow([oSize('s', 0)], null)).toBeNull();
    expect(priceToShow([], null)).toBeNull();
  });
});

describe('priceForDisplay', () => {
  it('keeps the known price when sold out, and is null only when nothing is priced', () => {
    expect(priceForDisplay([oSize('s', 0, { pricePaise: 100 })], null)).toEqual({ paise: 100, wasPaise: null, from: false });
    expect(priceForDisplay([oSize('s', 5, { pricePaise: null })], null)).toBeNull();
    expect(priceForDisplay([oSize('s', 5, { pricePaise: 100 }), oSize('m', 5, { pricePaise: 200 })], null)).toMatchObject({ from: true });
  });
  it('knows a piece option', () => {
    expect(isPieceOption(oSize('s', 1))).toBe(false);
    expect(isPieceOption({ ...oSize('s', 1), id: 'piece:a' })).toBe(true);
  });
});
