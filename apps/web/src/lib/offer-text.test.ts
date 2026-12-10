import { savedPriceFrom, type Offer } from '@argiva/domain';
import { describe, expect, it } from 'vitest';
import { formatIsoDate, offerSummary, offerStatus, offerDates } from './offer-text';

const normal = (() => {
  const priced = savedPriceFrom({
    method: 'piece_rate',
    typedPricePaise: 100000,
    rounding: { stepPaise: 100, mode: 'nearest' },
    gst: { enabled: false, rateBasisPoints: 300 },
  });
  if (!priced.ok) throw new Error('price');
  return priced.price;
})();
const typed = (priceBeforeGstPaise: number, startsOn: string | null = null, endsOn: string | null = null): Offer => ({ priceBeforeGstPaise, startsOn, endsOn });

describe('dates in words', () => {
  it('writes a date as people say it, whatever the time zone', () => {
    expect(formatIsoDate('2026-12-31')).toBe('31 December 2026');
    expect(formatIsoDate('2027-01-01')).toBe('1 January 2027');
  });
});

describe('an offer in words', () => {
  it('says the percentage off, or the price before GST', () => {
    expect(offerSummary({ percentBasisPoints: 1250, startsOn: null, endsOn: null })).toBe('12.5% off');
    expect(offerSummary(typed(70000))).toBe('₹700 before GST');
    expect(offerSummary(null)).toBe('No offer');
  });

  it('says when it runs', () => {
    expect(offerDates(typed(1))).toBe('No dates: until it is removed');
    expect(offerDates(typed(1, '2026-12-20', '2026-12-31'))).toBe('20 December 2026 to 31 December 2026');
    expect(offerDates(typed(1, '2026-12-20'))).toBe('From 20 December 2026, until it is removed');
    expect(offerDates(typed(1, null, '2026-12-31'))).toBe('Until 31 December 2026');
  });
});

describe('the status of an offer', () => {
  const today = '2026-12-15';
  it('says it runs until the end date, or until removed', () => {
    expect(offerStatus(typed(70000, null, '2026-12-31'), normal, today)).toBe('Runs until 31 December 2026');
    expect(offerStatus(typed(70000), normal, today)).toBe('Runs until it is removed');
  });

  it('says when it starts, and that it ended', () => {
    expect(offerStatus(typed(70000, '2026-12-20'), normal, today)).toBe('Starts 20 December 2026');
    expect(offerStatus(typed(70000, '2026-12-20', '2026-12-31'), normal, today)).toBe('Starts 20 December 2026 and runs until 31 December 2026');
    expect(offerStatus(typed(70000, null, '2026-12-14'), normal, today)).toBe('Ended on 14 December 2026');
  });

  it('says a running offer is ignored when it is not below the normal price', () => {
    expect(offerStatus(typed(100000), normal, today)).toBe('Ignored: not below the normal price');
    expect(offerStatus(typed(120000, null, '2026-12-31'), normal, today)).toBe('Ignored: not below the normal price');
  });

  it('does not judge an offer that has not started or ended by its price', () => {
    expect(offerStatus(typed(120000, '2026-12-20'), normal, today)).toBe('Starts 20 December 2026');
  });

  it('does not judge a whole-product percentage without a price', () => {
    expect(offerStatus({ percentBasisPoints: 1000, startsOn: null, endsOn: null }, null, today)).toBe('Runs until it is removed');
  });

  it('says there is none', () => {
    expect(offerStatus(null, normal, today)).toBe('No offer');
  });
});
