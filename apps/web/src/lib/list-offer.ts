/** What the staff list shows of the offers on a product. Pure: the server's list and Practice's ask it. */
import { activeOffer, type Offer, type SavedPrice } from '@argiva/domain';
import type { ListRow } from '../server/admin/product-list';

export interface Item {
  price: SavedPrice | null;
  offers: { product: Offer | null; size: Offer | null; piece: Offer | null };
}
/** The offer that applies to an item on a day, if it is lower than the normal price. */
export function lower(item: Item, day: string) {
  const active = activeOffer(item.price, item.offers, day);
  return active && !('ignored' in active) ? active : null;
}

export function offerOfRow(items: Item[], today: string): ListRow['offer'] {
  const starts = items
    .flatMap(({ offers }) => Object.values(offers).map((offer) => offer?.startsOn ?? null))
    .filter((day) => day !== null && day > today)
    .sort() as string[];
  // Today first; failing that, the first coming day on which an offer lowers a price.
  for (const day of [today, ...starts]) {
    const prices = items.flatMap((item) => (item.price ? [{ normal: item.price.finalPaise, active: lower(item, day) }] : []));
    const lowered = prices
      .flatMap((one) => (one.active ? [one.active] : []))
      .sort((a, b) => a.finalPaise - b.finalPaise);
    const first = lowered[0];
    if (!first) continue;
    const paid = prices.map((one) => one.active?.finalPaise ?? one.normal);
    const percent = first.offer.percentBasisPoints ?? null;
    return {
      percentBasisPoints: lowered.every((one) => (one.offer.percentBasisPoints ?? null) === percent) ? percent : null,
      fromPaise: Math.min(...paid),
      toPaise: Math.max(...paid),
      startsOn: first.offer.startsOn,
      endsOn: first.offer.endsOn,
      running: day === today,
    };
  }
  return null;
}
