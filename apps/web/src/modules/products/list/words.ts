/** How a row's values are said. */
import { indiaDate, type PublishItem } from '@argiva/domain';
import { formatPercent, formatRupees } from '../../../lib/rupees';
import type { ListRow } from '../../../server/admin/product-list';

const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "3 Dec", with the year when it is not this one. Both days are `YYYY-MM-DD`. */
export function shortDay(day: string, today: string): string {
  const [year, month, date] = day.split('-');
  return `${Number(date)} ${MONTHS[Number(month) - 1]}${year === today.slice(0, 4) ? '' : ` ${year}`}`;
}

export const clock = (date: Date): string => TIME.format(date);

/** "10:42" today, "Yesterday", then the date; all in Indian time. */
export function changedWhen(changedAt: Date, now: Date): string {
  const today = indiaDate(now);
  const day = indiaDate(changedAt);
  if (day === today) return clock(changedAt);
  if (day === indiaDate(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return 'Yesterday';
  return shortDay(day, today);
}

export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0]!.toUpperCase())
    .join('');

export const money = ({ fromPaise, toPaise }: { fromPaise: number; toPaise: number }): string =>
  fromPaise === toPaise ? formatRupees(fromPaise) : `${formatRupees(fromPaise)} to ${formatRupees(toPaise)}`;

const MISSING: Record<PublishItem, string> = {
  name: 'name',
  code: 'code',
  category: 'category',
  photo: 'photo',
  silver: 'silver',
  description: 'description',
  care: 'care',
  priced_stock: 'price',
};

export const missingWords = (missing: PublishItem[]): string =>
  missing.length
    ? `Missing: ${missing
        .slice(0, 2)
        .map((item) => MISSING[item])
        .join(', ')}`
    : 'Ready to publish';

export function offerWords(offer: NonNullable<ListRow['offer']>, today: string): string {
  const what = offer.percentBasisPoints === null ? 'On offer' : `${formatPercent(offer.percentBasisPoints)} off`;
  if (!offer.running && offer.startsOn) return `${what} from ${shortDay(offer.startsOn, today)}`;
  return offer.endsOn ? `${what} till ${shortDay(offer.endsOn, today)}` : `${what}, no end date`;
}

export type Stamp = 'live' | 'draft' | 'needs' | 'waiting' | 'problem';
export const STAMP_WORDS: Record<Stamp, string> = {
  live: 'LIVE',
  draft: 'DRAFT',
  needs: 'NEEDS PRICE',
  waiting: 'WAITING',
  problem: 'PROBLEM',
};

/** The one stamp a row shows. An archived product has none. */
export function stampOf(row: ListRow): Stamp | null {
  if (row.state === 'archived') return null;
  if (row.sentBack) return 'problem';
  // A product already on sale stays LIVE while this person's new price waits.
  if (row.waiting && row.waitingMine && row.state === 'draft') return 'waiting';
  if (row.needsPrice) return 'needs';
  return row.state === 'published' ? 'live' : 'draft';
}
