/**
 * What the check step shows for each row of the review, and what is sent for it. Both are read from
 * the same view, so the price on the screen is the price that is asked to be saved.
 */
import type { PriceResult } from '@argiva/pricing';
import { keyOf } from '../../../components/admin/prices/types';
import type { PublishInput, ReviewRow } from '../../../server/admin/price-review';

export type Choice = 'keep' | 'calculated';
export type Chip = 'all' | 'up' | 'down' | 'hand' | 'wait' | 'cant' | 'big' | 'stale';
export type PublishRow = PublishInput['rows'][number];

/** A change over this part of the price is pointed out, never blocked. */
export const BIG = 0.15;
export const isBig = (from: number, to: number) => from > 0 && Math.abs(to - from) / from > BIG;

export interface RowView {
  row: ReviewRow;
  key: string;
  choice: Choice;
  /** The new price with the choice made. */
  result: PriceResult;
  ticked: boolean;
  /** Keeping the typed price would change nothing, so there is nothing to send. */
  unchanged: boolean;
}

export const defaultChoice = (row: ReviewRow): Choice => (row.handSet && row.kept?.ok ? 'keep' : 'calculated');
/** Typed-by-hand, waiting and can't-work-out rows start unticked. */
export const defaultTick = (row: ReviewRow) => row.selected && !row.handSet && !row.waitingRequest && row.calculated.ok;

export function viewOf(row: ReviewRow, ticks: Record<string, boolean>, choices: Record<string, Choice>): RowView {
  const key = keyOf(row.target);
  const choice = choices[key] ?? defaultChoice(row);
  const result = row.handSet && choice === 'keep' && row.kept ? row.kept : row.calculated;
  const unchanged =
    row.handSet && choice === 'keep' && result.ok && result.finalPaise === row.now.finalPaise && result.chosenPaise === row.now.beforeGstPaise;
  return { row, key, choice, result, unchanged, ticked: result.ok && (ticks[key] ?? defaultTick(row)) };
}

/** The ticked rows that have something to send. */
export const toPublish = (views: RowView[]) => views.filter((view) => view.ticked && !view.unchanged);

export function publishRow({ row, choice, result }: RowView): PublishRow {
  return {
    target: row.target,
    expectedVersion: row.expectedVersion,
    expectedFinalPaise: result.ok ? result.finalPaise : 0,
    // Rounding and GST are applied again to the price as typed.
    ...(row.handSet && choice === 'keep' ? { typedPricePaise: row.now.beforeGstPaise } : {}),
  };
}

export const changeOf = ({ row, result }: RowView) => (result.ok ? result.finalPaise - row.now.finalPaise : 0);
const plain = ({ row, result }: RowView) => !row.handSet && !row.waitingRequest && result.ok;

export function inChip(view: RowView, chip: Chip, stale: ReadonlySet<string>): boolean {
  switch (chip) {
    case 'all':
      return true;
    case 'up':
      return plain(view) && changeOf(view) > 0;
    case 'down':
      return plain(view) && changeOf(view) < 0;
    case 'hand':
      return view.row.handSet;
    case 'wait':
      return view.row.waitingRequest;
    case 'cant':
      return !view.result.ok;
    case 'big':
      return view.result.ok && isBig(view.row.now.finalPaise, view.result.finalPaise);
    case 'stale':
      return stale.has(view.key);
  }
}
