/**
 * The new price of each row of Change many, and what is sent for it. Both are read from the same
 * view, so the price on the screen is the price that is asked to be saved.
 */
import { adjustPrice, type PriceAdjustment } from '@argiva/domain';
import { calculatePrice, type GstSetting, type PriceResult, type RoundingRule } from '@argiva/pricing';
import { keyOf } from '../../../components/admin/prices/types';
import { typedPriceSchema } from '../../../lib/product-schema';
import { formatPercent, formatRupees, parsePercent, parseRupees } from '../../../lib/rupees';
import { MESSAGES } from '../../../lib/refusal-messages';
import type { PieceRateRow } from '../../../server/admin/price-review';
import type { PublishRow } from '../rate/rows';

export type Unit = 'rupees' | 'percent';
export type Ready = { kind: 'ready'; typed: boolean; beforeGstPaise: number; result: Extract<PriceResult, { ok: true }> };
export type Outcome =
  /** Nothing typed and no amount. */
  | { kind: 'none' }
  | { kind: 'unchanged'; rounded?: boolean }
  /** Rounding a percentage would move the price against the direction asked. */
  | { kind: 'against' }
  /** The price would be nothing or less. */
  | { kind: 'zero' }
  | { kind: 'problem'; message: string }
  | Ready;

export interface RowView {
  row: PieceRateRow;
  key: string;
  ticked: boolean;
  /** Worked out for ticked rows only. */
  outcome: Outcome | null;
}

export interface Change {
  adjustment: PriceAdjustment | null;
  error: string | null;
  /** The percentage or rupees asked for, as shown. */
  words: string;
  down: boolean;
}

export function readChange(amount: string, unit: Unit, down: boolean): Change {
  const none = { adjustment: null, error: null, words: '', down };
  if (!amount.trim()) return none;
  const sign = down ? -1 : 1;
  if (unit === 'rupees') {
    const read = parseRupees(amount);
    if (!read.ok) return { ...none, error: read.message };
    return read.paise ? { ...none, adjustment: { kind: 'amount', paise: sign * read.paise }, words: formatRupees(read.paise) } : none;
  }
  const read = parsePercent(amount);
  if (!read.ok) return { ...none, error: read.message };
  return read.basisPoints
    ? { ...none, adjustment: { kind: 'percent', basisPoints: sign * read.basisPoints }, words: formatPercent(read.basisPoints) }
    : none;
}

/** A typed price wins over the amount. Worked out as the server will, before GST. */
function outcomeFor(row: PieceRateRow, typedText: string, change: Change, rounding: RoundingRule, gst: GstSetting): Outcome {
  const typed = typedText.trim();
  let beforeGstPaise: number;
  if (typed) {
    const read = parseRupees(typed);
    if (!read.ok) return { kind: 'problem', message: read.message };
    if (read.paise <= 0) return { kind: 'zero' };
    if (!typedPriceSchema.safeParse(read.paise).success) return { kind: 'problem', message: MESSAGES.invalid_price };
    beforeGstPaise = read.paise;
  } else {
    if (!change.adjustment) return { kind: 'none' };
    const next = adjustPrice(row.now.beforeGstPaise, change.adjustment, rounding);
    if (next === null) return change.down ? { kind: 'zero' } : { kind: 'problem', message: 'This change would make the price too large.' };
    const before = row.now.beforeGstPaise;
    if (change.down ? next > before : next < before) return { kind: 'against' };
    beforeGstPaise = next;
  }
  const result = calculatePrice({ method: 'piece_rate', typedPricePaise: beforeGstPaise, rounding, gst });
  if (!result.ok) return { kind: 'problem', message: result.detail };
  if (beforeGstPaise === row.now.beforeGstPaise && result.finalPaise === row.now.finalPaise) return { kind: 'unchanged', rounded: !typed && change.adjustment?.kind === 'percent' };
  return { kind: 'ready', typed: Boolean(typed), beforeGstPaise, result };
}

export function viewOf(
  row: PieceRateRow,
  ticks: Record<string, boolean>,
  typed: Record<string, string>,
  change: Change,
  rounding: RoundingRule,
  gst: GstSetting,
): RowView {
  const key = keyOf(row.target);
  const ticked = ticks[key] ?? false;
  return { row, key, ticked, outcome: ticked ? outcomeFor(row, typed[key] ?? '', change, rounding, gst) : null };
}

export type Sending = RowView & { outcome: Ready };
export const toPublish = (views: RowView[]) => views.filter((view): view is Sending => view.outcome?.kind === 'ready');

export const publishRow = ({ row, outcome }: Sending): PublishRow => ({
  target: row.target,
  expectedVersion: row.expectedVersion,
  expectedFinalPaise: outcome.result.finalPaise,
  typedPricePaise: outcome.beforeGstPaise,
});

/** The amount in words, with the first price it moves as the example and the rounding used. */
export function readBack(views: RowView[], change: Change, rounding: RoundingRule, gstOn: boolean): string | null {
  if (!change.adjustment) return null;
  if (!views.some((view) => view.ticked)) return 'Tick the prices to change.';
  const moved = toPublish(views).filter((view) => !view.outcome.typed);
  const first = moved[0];
  if (!first) return null;
  const rounded =
    change.adjustment.kind === 'percent'
      ? ` (${rounding.mode === 'up' ? 'rounded up to the next' : 'rounded to nearest'} ${formatRupees(rounding.stepPaise)})`
      : '';
  const count = moved.length === 1 ? '1 price' : `${moved.length} prices`;
  return `${change.down ? 'Lower' : 'Raise'} ${count} by ${change.words}${gstOn ? ' before GST' : ''}: ${formatRupees(first.row.now.finalPaise)} → ${formatRupees(first.outcome.result.finalPaise)}${rounded}`;
}
