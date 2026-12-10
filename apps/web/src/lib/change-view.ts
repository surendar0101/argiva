/** A requested change set out for reading: old and new values in rupees and percentages. */
import type { Offer, SavedPrice } from '@argiva/domain';
import type { ChargeLine } from '@argiva/pricing';
import type { CategoryDraft } from '../server/admin/categories';
import type { TemplateDraft } from '../server/admin/templates';
import { formatIsoDate, offerSummary } from './offer-text';
import { FINISH_LABELS, PERCENT_OF_LABELS, PURITY_LABELS } from './pricing-labels';
import { formatPercent, formatRupees, weightText } from './rupees';

export interface ChangeRow {
  label: string;
  /** Null when there was nothing: a new item or a new charge. */
  before: string | null;
  /** Null when the charge is being removed. */
  after: string | null;
  change: 'Changed' | 'Added' | 'Removed' | null;
}

/** What a charge adds: a set amount, an amount per gram or a percentage. */
export function describeValue(line: ChargeLine): string {
  if (line.basis === 'fixed') return `${formatRupees(line.value)} fixed amount`;
  if (line.basis === 'per_gram') return `${formatRupees(line.value)} per gram`;
  const of = line.percentOf ? PERCENT_OF_LABELS[line.percentOf].toLowerCase() : 'an unknown amount';
  return `${formatPercent(line.value)} of ${of}`;
}

export const describeLine = (line: ChargeLine): string =>
  `${line.name}: ${describeValue(line)}; ${line.customerVisible ? 'customers may see it' : 'hidden from customers'}`;

function row(label: string, before: string | null, after: string | null, isNew: boolean): ChangeRow {
  if (isNew) return { label, before: null, after, change: null };
  const change = before === after ? null : before === null ? 'Added' : after === null ? 'Removed' : 'Changed';
  return { label, before, after, change };
}

/** One line of the order: the position, and enough to tell apart charges with the same name. */
const place = (line: ChargeLine, index: number) => `${index + 1}. ${line.name} (${describeValue(line)})`;

/**
 * Where the charges sit, one per line, with where each used to be. Marked as changed only when
 * charges that stay have moved past each other; adding or removing one shifts the rest without that.
 */
function orderRow(before: ChargeLine[], after: ChargeLine[]): ChangeRow | null {
  const ids = (lines: ChargeLine[]) => lines.map((line) => line.id);
  const was = new Map(ids(before).map((id, index) => [id, index]));
  const stays = new Set(ids(after));
  if (JSON.stringify(ids(before)) === JSON.stringify(ids(after))) return null;
  const moved =
    JSON.stringify(ids(before).filter((id) => stays.has(id))) !== JSON.stringify(ids(after).filter((id) => was.has(id)));
  const used = (line: ChargeLine, index: number) => {
    const old = was.get(line.id);
    return old === undefined ? ', new' : old === index ? '' : `, was ${old + 1}`;
  };
  return {
    label: 'Order of charges',
    before: before.map(place).join('\n') || 'No charges',
    after: after.map((line, index) => `${place(line, index)}${used(line, index)}`).join('\n') || 'No charges',
    change: moved ? 'Changed' : null,
  };
}

/** One row for each charge, matched by its entry, and one for the order when the list differs. */
function lineRows(before: ChargeLine[] | null, after: ChargeLine[]): ChangeRow[] {
  const isNew = before === null;
  const old = new Map((before ?? []).map((line) => [line.id, line]));
  const kept = new Set(after.map((line) => line.id));
  const rows = after.map((line) => {
    const was = old.get(line.id);
    return row(`Charge “${line.name}”`, was ? describeLine(was) : null, describeLine(line), isNew);
  });
  for (const line of before ?? []) {
    if (!kept.has(line.id)) rows.push(row(`Charge “${line.name}”`, describeLine(line), null, isNew));
  }
  if (rows.length === 0) rows.push(row('Charges', isNew ? null : 'No charges', 'No charges', isNew));
  // The order matters: a percentage can include the charges above it.
  const order = before === null ? null : orderRow(before, after);
  return order ? [...rows, order] : rows;
}

const status = (active: boolean) => (active ? 'Active' : 'Deactivated');
const yesNo = (value: boolean) => (value ? 'Yes' : 'No');

export function categoryChanges(before: CategoryDraft | null, after: CategoryDraft): ChangeRow[] {
  const one = (label: string, show: (values: CategoryDraft) => string) =>
    row(label, before ? show(before) : null, show(after), before === null);
  return [
    one('Name', (v) => v.name),
    one('Silver rate per gram', (v) => formatRupees(v.ratePaisePerGram)),
    one('Purity', (v) => PURITY_LABELS[v.purity] ?? String(v.purity)),
    one('Purity checked', (v) => yesNo(v.purityVerified)),
    one('Finish', (v) => FINISH_LABELS[v.finish] ?? String(v.finish)),
    one('Status', (v) => status(v.active)),
    ...lineRows(before?.lines ?? null, after.lines),
  ];
}

export function templateChanges(before: TemplateDraft | null, after: TemplateDraft): ChangeRow[] {
  const one = (label: string, show: (values: TemplateDraft) => string) =>
    row(label, before ? show(before) : null, show(after), before === null);
  return [one('Name', (v) => v.name), one('Status', (v) => status(v.active)), ...lineRows(before?.lines ?? null, after.lines)];
}

function howSet(price: SavedPrice): string {
  if (price.input.method === 'piece_rate') return 'Typed';
  return price.handSet ? 'Typed over the calculated price' : 'Worked out by the calculator';
}

/** What the calculator worked from; nothing for a piece-rate price. */
const calculatorPart = (price: SavedPrice, show: (input: Extract<SavedPrice['input'], { method: 'calculator' }>) => string) =>
  price.input.method === 'calculator' ? show(price.input) : null;

/** An old and a new saved price: amounts, GST, how it was set and, for the calculator, what it used. */
export function priceChanges(before: SavedPrice | null, after: SavedPrice): ChangeRow[] {
  const isNew = before === null;
  const one = (label: string, show: (price: SavedPrice) => string | null) =>
    row(label, before ? show(before) : null, show(after), isNew);
  return [
    one('Price before GST', (price) => formatRupees(price.beforeGstPaise)),
    one('GST', (price) => (price.input.gst.enabled ? formatPercent(price.input.gst.rateBasisPoints) : 'Off')),
    one('Final amount', (price) => formatRupees(price.finalPaise)),
    one('How it was set', howSet),
    one('Weight', (price) =>
      calculatorPart(price, (input) => (input.weightCentigrams ? `${weightText(input.weightCentigrams)} g` : 'None')),
    ),
    one('Silver rate per gram', (price) =>
      calculatorPart(price, (input) => (input.ratePaisePerGram ? formatRupees(input.ratePaisePerGram) : 'None')),
    ),
  ].filter((line) => line.before !== null || line.after !== null);
}

/** An old and a new offer: its value and its dates. `after` is null when the offer is being removed. */
export function offerChanges(before: Offer | null, after: Offer | null): ChangeRow[] {
  const isNew = before === null;
  const date = (offer: Offer | null, key: 'startsOn' | 'endsOn') => (offer ? (offer[key] ? formatIsoDate(offer[key]) : 'No date') : null);
  return [
    row('Offer', before ? offerSummary(before) : null, after ? offerSummary(after) : null, isNew),
    row('Starts', date(before, 'startsOn'), date(after, 'startsOn'), isNew),
    row('Ends', date(before, 'endsOn'), date(after, 'endsOn'), isNew),
  ];
}
