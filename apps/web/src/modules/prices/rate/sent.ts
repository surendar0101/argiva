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

/**
 * With these sent. Each price stays with the rates it was sent with: it joins the entry for the same
 * rates, and one sent again leaves the entry it was in.
 */
export function addSent(all: Sent[], proposed: ProposedRate[], keys: string[]): Sent[] {
  if (!keys.length) return all;
  const again = new Set(keys);
  const rates = ratesKey(proposed);
  const same = all.find((one) => ratesKey(one.proposed) === rates);
  return [
    ...all
      .filter((one) => one !== same)
      .map((one) => ({ ...one, keys: one.keys.filter((key) => !again.has(key)) }))
      .filter((one) => one.keys.length),
    { proposed, keys: [...new Set([...(same?.keys ?? []), ...keys])] },
  ];
}

/** The rates of a `ratesKey`. */
export const ratesIn = (rates: string): ProposedRate[] =>
  (JSON.parse(rates) as [string, number][]).map(([silverCategoryId, ratePaisePerGram]) => ({ silverCategoryId, ratePaisePerGram, expectedVersion: 0 }));

/**
 * Whether prices sent at these rates may join the batch that asked for `open` (a `ratesKey`): they
 * share a silver type, and every type they share has the same rate.
 */
export const joins = (open: string, rates: ProposedRate[]) => {
  const asked = ratesIn(open);
  return sharesCategory(asked, rates) && !asked.some((old) => otherRate(old, rates));
};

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
export const stillOpen = (rates: string, categories: SilverRate[]) => !ratesIn(rates).some((rate) => notWaiting(rate, categories));
