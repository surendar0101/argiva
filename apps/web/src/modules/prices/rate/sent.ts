/**
 * The prices a Manager has sent with a new rate, while that rate may still wait for the Owner. A rate
 * request replaces the one waiting for its silver category, so under another rate those prices can no
 * longer be approved.
 */
import { formatRupees } from '../../../lib/rupees';
import type { ProposedRate } from '../../../server/admin/rate-change';
import type { SilverRate } from '../desk';

export interface Sent {
  /** The rates they were worked out at. */
  proposed: ProposedRate[];
  keys: string[];
}

/** What makes two proposals the same: the categories and their rates, not the versions seen. */
export const ratesKey = (rates: ProposedRate[]) =>
  JSON.stringify(rates.map((rate) => [rate.silverCategoryId, rate.ratePaisePerGram]).sort());

/** Whether two proposals ask for a rate of the same category. */
export const sharesCategory = (a: ProposedRate[], b: ProposedRate[]) =>
  a.some((one) => b.some((other) => other.silverCategoryId === one.silverCategoryId));

/** With these sent: what was sent for the same categories is taken into the new entry. */
export function addSent(all: Sent[], proposed: ProposedRate[], keys: string[]): Sent[] {
  const before = all.filter((one) => sharesCategory(one.proposed, proposed));
  return [
    ...all.filter((one) => !before.includes(one)),
    { proposed, keys: [...new Set([...before.flatMap((one) => one.keys), ...keys])] },
  ];
}

const otherRate = (old: ProposedRate, rates: ProposedRate[]) =>
  rates.some((rate) => rate.silverCategoryId === old.silverCategoryId && rate.ratePaisePerGram !== old.ratePaisePerGram);

/** What was sent that sending these rates would leave without its rate. */
export const replacedBy = (all: Sent[], rates: ProposedRate[]): Sent[] =>
  all.filter((one) => one.keys.length && one.proposed.some((old) => otherRate(old, rates)));

export function strandedLine(all: Sent[], rates: ProposedRate[]): string | null {
  const replaced = replacedBy(all, rates);
  if (!replaced.length) return null;
  const old = [...new Set(replaced.flatMap((one) => one.proposed.filter((rate) => otherRate(rate, rates))).map((rate) => formatRupees(rate.ratePaisePerGram)))].join(', ');
  const count = new Set(replaced.flatMap((one) => one.keys)).size;
  return count === 1
    ? `1 price already sent uses ${old} and can’t be approved after a new rate. It is ticked to send again.`
    : `${count} prices already sent use ${old} and can’t be approved after a new rate. They are ticked to send again.`;
}

/** The rate is known not to wait any more: decided, or replaced. */
const notWaiting = (rate: ProposedRate, categories: SilverRate[]) => {
  const waiting = categories.find((category) => category.id === rate.silverCategoryId)?.waitingPaise;
  return waiting !== undefined && waiting !== rate.ratePaisePerGram;
};

/**
 * What still holds after reading the rates. Sent prices are forgotten once their rates are saved or no
 * rate waits at all; with another rate waiting they are stranded, so they are still remembered.
 */
export const stillSent = (all: Sent[], categories: SilverRate[]): Sent[] =>
  all.filter((one) =>
    one.proposed.some((rate) => {
      const category = categories.find((other) => other.id === rate.silverCategoryId);
      return !category || (category.ratePaisePerGram !== rate.ratePaisePerGram && category.waitingPaise !== null);
    }),
  );

/** A batch can be joined only while every rate it asked for waits as it asked. `rates` is a `ratesKey`. */
export const stillOpen = (rates: string, categories: SilverRate[]) =>
  !(JSON.parse(rates) as [string, number][]).some(([silverCategoryId, ratePaisePerGram]) =>
    notWaiting({ silverCategoryId, ratePaisePerGram, expectedVersion: 0 }, categories),
  );
