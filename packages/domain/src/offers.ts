/**
 * Offers: a lower price for a product (a percentage off every size and piece), a size or a piece
 * (a typed price before GST), for a run of whole days in India. Which offer applies, and at what
 * price, is worked out when the price is read, so no scheduled job is needed. Dates are
 * 'YYYY-MM-DD' text throughout; nothing here depends on the server's time zone.
 */
import { calculatePrice } from '@argiva/pricing';
import { adjustPrice } from './price-changes';
import { MAX_AMOUNT_PAISE, type SavedPrice } from './products';

export interface Offer {
  /** For a product: the percentage off, in basis points, from 1 to 9999. */
  percentBasisPoints?: number | undefined;
  /** For a size or piece: the offer price before GST, in paise. */
  priceBeforeGstPaise?: number | undefined;
  /** The first day it runs; null means it has already started. */
  startsOn: string | null;
  /** The last day it runs, inclusive; null means until it is removed. */
  endsOn: string | null;
}

export type OfferTargetType = 'product' | 'size' | 'piece';
export type OfferState = 'upcoming' | 'running' | 'ended';

const DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether this is a date that exists, written YYYY-MM-DD. */
export function isRealDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE_SHAPE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const INDIA_OFFSET_MINUTES = 5 * 60 + 30;

/** The calendar date in India (UTC+5:30, no daylight saving) at this moment. */
export function indiaDate(now: Date): string {
  return new Date(now.getTime() + INDIA_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

/** An offer as stored: null when it holds neither value, which is a removed one. */
export function offerFromColumns(columns: {
  percentBasisPoints: number | null;
  priceBeforeGstPaise: number | null;
  startsOn: string | null;
  endsOn: string | null;
}): Offer | null {
  const { percentBasisPoints, priceBeforeGstPaise, startsOn, endsOn } = columns;
  const offer: Offer = {
    ...(percentBasisPoints === null ? {} : { percentBasisPoints }),
    ...(priceBeforeGstPaise === null ? {} : { priceBeforeGstPaise }),
    startsOn,
    endsOn,
  };
  return hasOffer(offer) ? offer : null;
}

/** An offer with neither value is a removed one: "no offer" everywhere. */
export const hasOffer = (offer: Offer | null | undefined): offer is Offer =>
  !!offer && (offer.percentBasisPoints != null || offer.priceBeforeGstPaise != null);

/** `today` is `indiaDate(now)`. Dates compare as text because they are zero-padded. */
export function offerState(offer: Pick<Offer, 'startsOn' | 'endsOn'>, today: string): OfferState {
  if (offer.startsOn !== null && today < offer.startsOn) return 'upcoming';
  if (offer.endsOn !== null && today > offer.endsOn) return 'ended';
  return 'running';
}

/** The most specific offer that is running today: a piece's, else its size's, else the product's. */
export function bestOffer(
  offers: { product?: Offer | null | undefined; size?: Offer | null | undefined; piece?: Offer | null | undefined },
  today: string,
): Offer | null {
  for (const offer of [offers.piece, offers.size, offers.product]) {
    if (hasOffer(offer) && offerState(offer, today) === 'running') return offer;
  }
  return null;
}

/**
 * What customers would pay with the offer, from the price saved for the item, which also holds the
 * rounding and GST to use. A typed price is used as typed; a percentage comes off the price before
 * GST and then follows the rounding rule. GST is added and the total rounded to the rupee, as for
 * any price. Ignored, not used, when the final price is not lower than the normal one.
 */
export function offerPrice(
  saved: SavedPrice,
  offer: Offer,
): { finalPaise: number; beforeGstPaise: number } | { ignored: 'not_lower' } {
  const { rounding, gst } = saved.input;
  const beforeGstPaise =
    offer.priceBeforeGstPaise ??
    (offer.percentBasisPoints === undefined
      ? null
      : adjustPrice(saved.beforeGstPaise, { kind: 'percent', basisPoints: -offer.percentBasisPoints }, rounding));
  if (beforeGstPaise === null) return { ignored: 'not_lower' };
  // GST and rounding of the total are the same for every price, so a typed price shows them.
  const priced = calculatePrice({ method: 'piece_rate', rounding, gst, typedPricePaise: beforeGstPaise });
  if (!priced.ok || priced.finalPaise >= saved.finalPaise) return { ignored: 'not_lower' };
  return { finalPaise: priced.finalPaise, beforeGstPaise };
}

/**
 * The offer an item has today and what it comes to: the best running one for its product, size and
 * piece, worked out against the item's saved price. Ignored if that offer is not lower; none without
 * a running offer or a saved price.
 */
export function activeOffer(
  saved: SavedPrice | null,
  offers: { product?: Offer | null | undefined; size?: Offer | null | undefined; piece?: Offer | null | undefined },
  today: string,
): ({ offer: Offer } & ({ finalPaise: number; beforeGstPaise: number } | { ignored: 'not_lower' })) | null {
  const offer = bestOffer(offers, today);
  if (!offer || !saved) return null;
  return { offer, ...offerPrice(saved, offer) };
}

export type OfferProblem = 'invalid_offer_value' | 'invalid_offer_dates' | 'offer_dates_order' | 'offer_ended';

const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;

/**
 * The first thing wrong with an offer as it would be saved, or null. A product takes a percentage
 * only; a size or piece a typed price only. Dates must be real, the end not before the start, and
 * the end not already past.
 */
export function checkOffer(type: OfferTargetType, offer: Offer, today: string): OfferProblem | null {
  const { percentBasisPoints, priceBeforeGstPaise, startsOn, endsOn } = offer;
  if (type === 'product') {
    if (priceBeforeGstPaise != null || !isWhole(percentBasisPoints, 1, 9999)) return 'invalid_offer_value';
  } else if (percentBasisPoints != null || !isWhole(priceBeforeGstPaise, 1, MAX_AMOUNT_PAISE)) {
    return 'invalid_offer_value';
  }
  if ((startsOn !== null && !isRealDate(startsOn)) || (endsOn !== null && !isRealDate(endsOn))) return 'invalid_offer_dates';
  if (startsOn !== null && endsOn !== null && endsOn < startsOn) return 'offer_dates_order';
  if (endsOn !== null && endsOn < today) return 'offer_ended';
  return null;
}

/** The same offer, nothing more: for "nothing changed". */
export const isSameOffer = (a: Offer, b: Offer): boolean =>
  (a.percentBasisPoints ?? null) === (b.percentBasisPoints ?? null) &&
  (a.priceBeforeGstPaise ?? null) === (b.priceBeforeGstPaise ?? null) &&
  a.startsOn === b.startsOn &&
  a.endsOn === b.endsOn;
