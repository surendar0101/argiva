/**
 * The prices a Manager has sent of a rate change not yet finished. A rate request replaces the one
 * waiting for its silver category, so under a new rate those prices can no longer be approved.
 */
import { formatRupees } from '../../../lib/rupees';
import type { ProposedRate } from '../../../server/admin/rate-change';

export interface Sent {
  /** The rates they were worked out at. */
  proposed: ProposedRate[];
  keys: string[];
}

/** What makes two proposals the same: the categories and their rates, not the versions seen. */
export const ratesKey = (rates: ProposedRate[]) =>
  JSON.stringify(rates.map((rate) => [rate.silverCategoryId, rate.ratePaisePerGram]).sort());

/** The sent rates that sending these would replace. */
export function replacedBy(sent: Sent | null, rates: ProposedRate[]): ProposedRate[] {
  if (!sent?.keys.length || !rates.length || ratesKey(sent.proposed) === ratesKey(rates)) return [];
  return sent.proposed.filter((old) => rates.some((rate) => rate.silverCategoryId === old.silverCategoryId));
}

export function strandedLine(sent: Sent | null, rates: ProposedRate[]): string | null {
  const replaced = replacedBy(sent, rates);
  if (!replaced.length) return null;
  const old = replaced.map((rate) => formatRupees(rate.ratePaisePerGram)).join(', ');
  const count = sent!.keys.length;
  return count === 1
    ? `1 price already sent uses ${old} and can’t be approved after a new rate. It is ticked to send again.`
    : `${count} prices already sent use ${old} and can’t be approved after a new rate. They are ticked to send again.`;
}
