/** Offers written for people: dates, values and the status of an offer, always in India's calendar. */
import { hasOffer, offerPrice, offerState, type Offer, type SavedPrice } from '@argiva/domain';
import { formatPercent, formatRupees } from './rupees';

const DATE = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** 'YYYY-MM-DD' as "31 December 2026". A date has no time zone, so it is read as it is written. */
export const formatIsoDate = (date: string): string => DATE.format(new Date(`${date}T00:00:00Z`));

/** The value alone: a percentage off, or a price before GST. */
export function offerSummary(offer: Offer | null | undefined): string {
  if (!hasOffer(offer)) return 'No offer';
  return offer.percentBasisPoints === undefined ? `${formatRupees(offer.priceBeforeGstPaise!)} before GST` : `${formatPercent(offer.percentBasisPoints)} off`;
}

/** When it runs, as a phrase. */
export function offerDates({ startsOn, endsOn }: Pick<Offer, 'startsOn' | 'endsOn'>): string {
  if (startsOn && endsOn) return `${formatIsoDate(startsOn)} to ${formatIsoDate(endsOn)}`;
  if (startsOn) return `From ${formatIsoDate(startsOn)}, until it is removed`;
  if (endsOn) return `Until ${formatIsoDate(endsOn)}`;
  return 'No dates: until it is removed';
}

/**
 * Where an offer stands today, in words. `normal` is the price in use of the size or piece, which a
 * running offer must be below; a whole-product percentage has none here, as each item decides for
 * itself.
 */
export function offerStatus(offer: Offer | null | undefined, normal: SavedPrice | null, today: string): string {
  if (!hasOffer(offer)) return 'No offer';
  const state = offerState(offer, today);
  if (state === 'ended') return `Ended on ${formatIsoDate(offer.endsOn!)}`;
  const until = offer.endsOn ? `runs until ${formatIsoDate(offer.endsOn)}` : 'runs until it is removed';
  if (state === 'upcoming') return `Starts ${formatIsoDate(offer.startsOn!)}${offer.endsOn ? ` and ${until}` : ''}`;
  if (normal && 'ignored' in offerPrice(normal, offer)) return 'Ignored: not below the normal price';
  return `${until[0]!.toUpperCase()}${until.slice(1)}`;
}
