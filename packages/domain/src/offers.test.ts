import type { PriceInput, RoundingRule } from '@argiva/pricing';
import { describe, expect, it } from 'vitest';
import {
  activeOffer,
  bestOffer,
  checkOffer,
  hasOffer,
  indiaDate,
  isRealDate,
  offerPrice,
  offerState,
  type Offer,
} from './offers';
import { savedPriceFrom, type SavedPrice } from './products';

const rule: RoundingRule = { stepPaise: 1000, mode: 'nearest' };
const saved = (typed: number, gstOn = false, rounding = rule): SavedPrice => {
  const input: PriceInput = { method: 'piece_rate', typedPricePaise: typed, rounding, gst: { enabled: gstOn, rateBasisPoints: 300 } };
  const priced = savedPriceFrom(input);
  if (!priced.ok) throw new Error(priced.reason);
  return priced.price;
};
const typed = (priceBeforeGstPaise: number, startsOn: string | null = null, endsOn: string | null = null): Offer => ({
  priceBeforeGstPaise,
  startsOn,
  endsOn,
});
const percent = (percentBasisPoints: number, startsOn: string | null = null, endsOn: string | null = null): Offer => ({
  percentBasisPoints,
  startsOn,
  endsOn,
});

describe('the date in India', () => {
  it('changes at 18:30 UTC, whatever the server time zone', () => {
    expect(indiaDate(new Date('2026-12-31T18:29:59Z'))).toBe('2026-12-31');
    expect(indiaDate(new Date('2026-12-31T18:30:00Z'))).toBe('2027-01-01');
    expect(indiaDate(new Date('2026-12-31T00:00:00Z'))).toBe('2026-12-31');
    expect(indiaDate(new Date('2028-02-28T18:30:00Z'))).toBe('2028-02-29');
  });
});

describe('real dates', () => {
  it('accepts only YYYY-MM-DD dates that exist', () => {
    expect(isRealDate('2026-12-31')).toBe(true);
    expect(isRealDate('2028-02-29')).toBe(true);
    for (const bad of ['2027-02-29', '2026-13-01', '2026-00-10', '2026-12-32', '26-12-31', '2026-1-1', '2026-12-31T00:00', '', 'tomorrow', 20261231]) {
      expect(isRealDate(bad)).toBe(false);
    }
  });
});

describe('when an offer runs', () => {
  it('is upcoming before the start, running from it, and ended after the end date', () => {
    const offer = typed(1000, '2026-12-10', '2026-12-20');
    expect(offerState(offer, '2026-12-09')).toBe('upcoming');
    expect(offerState(offer, '2026-12-10')).toBe('running');
    expect(offerState(offer, '2026-12-20')).toBe('running');
    expect(offerState(offer, '2026-12-21')).toBe('ended');
  });

  it('runs for ever without dates, from the start with no end, until the end with no start', () => {
    expect(offerState(typed(1000), '2030-01-01')).toBe('running');
    expect(offerState(typed(1000, '2026-12-10'), '2026-12-11')).toBe('running');
    expect(offerState(typed(1000, null, '2026-12-10'), '2020-01-01')).toBe('running');
  });
});

describe('no offer', () => {
  it('is a row with neither value', () => {
    expect(hasOffer({ startsOn: null, endsOn: null })).toBe(false);
    expect(hasOffer(null)).toBe(false);
    expect(hasOffer(typed(1000))).toBe(true);
    expect(hasOffer(percent(1000))).toBe(true);
  });
});

describe('the best offer', () => {
  const today = '2026-12-15';
  it('is the most specific one that is running: piece, then size, then product', () => {
    const product = percent(1000);
    const size = typed(5000);
    const piece = typed(4000);
    expect(bestOffer({ product, size, piece }, today)).toBe(piece);
    expect(bestOffer({ product, size }, today)).toBe(size);
    expect(bestOffer({ product }, today)).toBe(product);
    expect(bestOffer({}, today)).toBeNull();
  });

  it('passes over offers that have not started, have ended or are removed', () => {
    const product = percent(1000);
    expect(bestOffer({ product, size: typed(5000, '2026-12-16') }, today)).toBe(product);
    expect(bestOffer({ product, piece: typed(5000, null, '2026-12-14') }, today)).toBe(product);
    expect(bestOffer({ product, size: { startsOn: null, endsOn: null } }, today)).toBe(product);
    expect(bestOffer({ size: typed(5000, '2026-12-16') }, today)).toBeNull();
  });
});

describe('the price with an offer', () => {
  it('uses a typed price as it is, with the saved GST and rounding on the total only', () => {
    const normal = saved(100000, true);
    expect(offerPrice(normal, typed(90000))).toEqual({ beforeGstPaise: 90000, finalPaise: 92700 });
    // No rounding to the 10 rupee step for a typed price.
    expect(offerPrice(saved(100000), typed(90050))).toEqual({ beforeGstPaise: 90050, finalPaise: 90050 });
  });

  it('takes a percentage off the price before GST, rounds it by the rule, then adds GST', () => {
    const normal = saved(100000, true);
    // 12.5% off 1000.00 is 875.00, which the 10 rupee step makes 880.00; GST 3% is 26.40; total 906.40, to the rupee: 906.
    expect(offerPrice(normal, percent(1250))).toEqual({ beforeGstPaise: 88000, finalPaise: 90600 });
    expect(offerPrice(saved(100000), percent(1000))).toEqual({ beforeGstPaise: 90000, finalPaise: 90000 });
  });

  it('is ignored when it is not lower than the normal price', () => {
    const normal = saved(100000);
    expect(offerPrice(normal, typed(100000))).toEqual({ ignored: 'not_lower' });
    expect(offerPrice(normal, typed(120000))).toEqual({ ignored: 'not_lower' });
    // Rounded up by the rule, a small percentage can come back to the normal price.
    expect(offerPrice(saved(100000, false, { stepPaise: 1000, mode: 'up' }), percent(1))).toEqual({ ignored: 'not_lower' });
  });

  it('compares final prices, so a lower price before GST that is not lower in total is ignored', () => {
    const normal = saved(100050, true);
    expect(offerPrice(normal, typed(100000))).toEqual({ beforeGstPaise: 100000, finalPaise: 103000 });
    // 999.99 plus GST is 1029.99, which the whole-rupee rounding makes 1030: not lower than 1030.
    expect(offerPrice(saved(100000, true), typed(99999))).toEqual({ ignored: 'not_lower' });
  });

  it('is ignored when a percentage leaves nothing', () => {
    expect(offerPrice(saved(5), percent(9999))).toEqual({ ignored: 'not_lower' });
  });
});

describe('the offer an item has today', () => {
  const today = '2026-12-15';
  const normal = saved(100000);

  it('is the most specific running offer with its price', () => {
    expect(activeOffer(normal, { product: percent(1000), size: typed(80000) }, today)).toEqual({
      offer: typed(80000),
      finalPaise: 80000,
      beforeGstPaise: 80000,
    });
    expect(activeOffer(normal, { product: percent(1000) }, today)).toMatchObject({ finalPaise: 90000 });
  });

  it('is ignored, and a less specific offer is not used in its place, when the best one is not lower', () => {
    expect(activeOffer(normal, { product: percent(1000), piece: typed(120000) }, today)).toEqual({ offer: typed(120000), ignored: 'not_lower' });
  });

  it('is none without a running offer or without a saved price', () => {
    expect(activeOffer(normal, { product: percent(1000, '2026-12-16') }, today)).toBeNull();
    expect(activeOffer(null, { product: percent(1000) }, today)).toBeNull();
    expect(activeOffer(normal, {}, today)).toBeNull();
  });
});

describe('checking an offer', () => {
  const today = '2026-12-15';
  it('takes a percentage from 0.01% to 99.99% for a product only', () => {
    expect(checkOffer('product', percent(1), today)).toBeNull();
    expect(checkOffer('product', percent(9999), today)).toBeNull();
    for (const bad of [0, 10000, -1, 1.5]) expect(checkOffer('product', percent(bad), today)).toBe('invalid_offer_value');
    expect(checkOffer('product', typed(1000), today)).toBe('invalid_offer_value');
    expect(checkOffer('size', percent(1000), today)).toBe('invalid_offer_value');
  });

  it('takes a typed price of 1 paisa to the maximum for a size or piece', () => {
    expect(checkOffer('size', typed(1), today)).toBeNull();
    expect(checkOffer('piece', typed(2_147_483_647), today)).toBeNull();
    for (const bad of [0, -5, 1.5, 2_147_483_648]) expect(checkOffer('piece', typed(bad), today)).toBe('invalid_offer_value');
    expect(checkOffer('size', {} as Offer, today)).toBe('invalid_offer_value');
    expect(checkOffer('size', { ...typed(100), percentBasisPoints: 100 }, today)).toBe('invalid_offer_value');
  });

  it('wants real dates, the end not before the start, and an end that is not past', () => {
    expect(checkOffer('size', typed(100, '2026-02-30', null), today)).toBe('invalid_offer_dates');
    expect(checkOffer('size', typed(100, null, 'soon'), today)).toBe('invalid_offer_dates');
    expect(checkOffer('size', typed(100, '2026-12-20', '2026-12-19'), today)).toBe('offer_dates_order');
    expect(checkOffer('size', typed(100, '2026-12-20', '2026-12-20'), today)).toBeNull();
    expect(checkOffer('size', typed(100, null, '2026-12-14'), today)).toBe('offer_ended');
    expect(checkOffer('size', typed(100, null, '2026-12-15'), today)).toBeNull();
  });
});
