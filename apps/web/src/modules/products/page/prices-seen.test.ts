import { describe, expect, it } from 'vitest';
import { priceMark } from '../../../lib/price-mark';
import type { PagePiece, PageSize } from './page-product';
import { markToSend, pageBehind, pieceKey, sizeKey, type OwnPrice } from './prices-seen';

const item = (id: string, priceVersion: number, paise: number | null) => ({
  id,
  version: 1,
  priceVersion,
  weightCentigrams: null,
  priced: paise !== null,
  price: paise === null ? null : { finalPaise: paise, beforeGstPaise: paise, gst: false },
  waiting: null,
});
const size = (id: string, version: number, paise: number | null): PageSize => ({ ...item(id, version, paise), sizeValueId: `v-${id}`, label: id, quantity: 1 });
const piece = (id: string, version: number, paise: number | null, sizeId = 'a'): PagePiece => ({ ...item(id, version, paise), code: id, sizeId, state: 'available' });
const page = (sizes: PageSize[], pieces: PagePiece[] = []) => ({ sizes, pieces, priceMark: priceMark([...sizes, ...pieces]) });
const own = (...entries: [string, OwnPrice][]) => new Map(entries);
const A = sizeKey('v-a');

describe('the prices to publish with', () => {
  it('takes this person’s own new price', () => {
    const now = page([size('a', 2, 500)]);
    expect(markToSend(page([size('a', 1, null)]), now, own([A, { paise: 500, over: 1 }]))).toBe(now.priceMark);
  });

  it('does not take a colleague’s price that came with it', () => {
    const seen = page([size('a', 1, null), size('b', 1, null)]);
    const now = page([size('a', 2, 500), size('b', 2, 700)]);
    expect(markToSend(seen, now, own([A, { paise: 500, over: 1 }]))).toBe(seen.priceMark);
  });

  it('does not take a colleague’s price put over this person’s own', () => {
    const seen = page([size('a', 1, 400)]);
    expect(markToSend(seen, page([size('a', 3, 900)]), own([A, { paise: 500, over: 1 }]))).toBe(seen.priceMark);
  });

  it('takes a size just ticked and priced, a new weight with its price, and prices that went', () => {
    const now = page([size('a', 3, 500), size('b', 0, 700)]);
    const mine = own([A, { paise: 500, over: 1 }], [sizeKey('v-b'), { paise: 700, over: null }]);
    expect(markToSend(page([size('a', 1, 400), size('c', 1, 300)]), now, mine)).toBe(now.priceMark);
  });

  it('takes a piece that got the price of a size known, and no other', () => {
    const seen = page([size('a', 1, 500)], [piece('p', 1, null)]);
    const taken = page([size('a', 1, 500)], [piece('p', 2, 500), piece('new', 0, 500)]);
    expect(markToSend(seen, taken, own())).toBe(taken.priceMark);
    expect(markToSend(seen, page([size('a', 1, 500)], [piece('p', 2, 800)]), own())).toBe(seen.priceMark);
    const unseen = page([size('a', 2, 900)], [piece('p', 2, 900)]);
    expect(markToSend(seen, unseen, own())).toBe(seen.priceMark);
    // One that had another price is not taking it.
    const other = page([size('a', 1, 500)], [piece('p', 1, 300)]);
    expect(markToSend(other, page([size('a', 1, 500)], [piece('p', 2, 500)]), own())).toBe(other.priceMark);
  });

  it('knows that the page is behind until every own save is on it', () => {
    const mine = own([A, { paise: 500, over: 1 }], [pieceKey('p'), { paise: 600, over: 1 }], [sizeKey('v-b'), { paise: 700, over: null }]);
    expect(pageBehind(page([size('a', 2, 500)], [piece('p', 1, null)]), mine)).toBe(true);
    expect(pageBehind(page([size('a', 2, 500)], [piece('p', 2, 600)]), mine)).toBe(true);
    expect(pageBehind(page([size('a', 2, 500), size('b', 0, 700)], [piece('p', 2, 600)]), mine)).toBe(false);
  });
});
