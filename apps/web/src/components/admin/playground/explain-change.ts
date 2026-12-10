/**
 * One plain sentence saying how an item's price changed and why. It only names a cause that
 * produced the difference: each changed setting is tried against the pricing module, and one that
 * makes no difference to this item, alone or with any of the others, is left out. For a piece moved
 * to another category the sentence says which category prices it now: that category's rate and
 * charges are not described as silver or charges changing, and a later edit to them is not credited
 * to the act of moving. Without the inputs, no cause is claimed.
 */
import { calculatePrice, type ChargeLine, type ComparisonRow, type PriceInput, type PriceResult } from '@argiva/pricing';
import { formatPercent, formatRupees, weightText } from '../../../lib/rupees';

export interface ChangeInputs {
  /** What the saved price was worked out from. */
  before: PriceInput;
  /** The same item with the changes. */
  after: PriceInput;
  /** Calculator items: the category of the saved price and the category now. */
  category?: { before: CategoryRef; after: CategoryRef } | undefined;
}

export interface CategoryRef {
  id: string;
  name: string;
}

/** A comparison row, with the inputs it was made from when a cause is wanted. */
export type ExplainedRow = ComparisonRow & { inputs?: ChangeInputs };

type Failed = Extract<PriceResult, { ok: false }>;

/** Why there is no price, in words for the screen. The module's own words can be technical. */
export function plainProblem({ reason, detail }: Failed): string {
  if (reason === 'missing_rate') return 'Add the silver rate.';
  if (reason === 'missing_weight') return 'Add the weight.';
  if (reason === 'missing_price') return 'Type a price.';
  if (detail.startsWith('The price is too large')) return 'The price is too large to work out exactly.';
  if (detail.startsWith('The price comes to nothing')) return 'The price comes to nothing. Check the weight, silver rate and charges.';
  return 'The price cannot be worked out from these numbers. Check the weight, silver rate and charges.';
}

export const finalOf = (result: PriceResult): number | null => (result.ok ? result.finalPaise : null);

/** What can change about an item, in the order they are named. */
const FACTORS = ['category', 'rate', 'weight', 'charges', 'typed', 'rounding', 'gst'] as const;
type Factor = (typeof FACTORS)[number];

/** The parts of a charge that can alter an amount: not its name or who may see it. */
const amountParts = (lines: ChargeLine[]) => lines.map((line) => [line.id, line.basis, line.value, line.basis === 'percent' ? line.percentOf : null]);

const calculator = (input: PriceInput) => (input.method === 'calculator' ? input : null);

/** The parts of an input that one factor stands for, in a form that can be compared. */
function part(input: PriceInput, factor: Exclude<Factor, 'category'>): unknown {
  switch (factor) {
    case 'rate':
      return calculator(input)?.ratePaisePerGram;
    case 'weight':
      return calculator(input)?.weightCentigrams;
    case 'charges': {
      const one = calculator(input);
      return one ? [amountParts(one.lines), one.overrides ?? []] : null;
    }
    case 'typed':
      return input.typedPricePaise;
    case 'rounding':
      return [input.rounding.stepPaise, input.rounding.mode];
    case 'gst':
      return input.gst.enabled ? input.gst.rateBasisPoints : 'off';
  }
}

/** `base` with the named factors taken from `after`. */
function applied({ before, after }: ChangeInputs, factors: readonly Factor[]): PriceInput {
  const next = { ...before } as Record<string, unknown>;
  const from = after as unknown as Record<string, unknown>;
  const keys: Record<Factor, string[]> = {
    // Moving to another category brings its rate and charges.
    category: ['ratePaisePerGram', 'lines', 'overrides'],
    rate: ['ratePaisePerGram'],
    weight: ['weightCentigrams'],
    charges: ['lines', 'overrides'],
    typed: ['typedPricePaise'],
    rounding: ['rounding'],
    gst: ['gst'],
  };
  for (const factor of factors) for (const key of keys[factor]) next[key] = from[key];
  return next as unknown as PriceInput;
}

const priceWith = (inputs: ChangeInputs, factors: readonly Factor[]) => finalOf(calculatePrice(applied(inputs, factors)));

const moved = ({ category }: ChangeInputs) => category !== undefined && category.before.id !== category.after.id;

/** Every selection from a list, including none of it and all of it. */
const selections = <T>(from: T[]): T[][] =>
  from.reduce<T[][]>((chosen, one) => [...chosen, ...chosen.map((some) => [...some, one])], [[]]);

/** The changed settings that produced the difference between the two prices. */
function causes(inputs: ChangeInputs, before: number, after: number): Factor[] {
  const typed = inputs.after.typedPricePaise !== undefined;
  const changed = FACTORS.filter((factor) => {
    // Under a typed price the new price does not depend on these.
    if (typed && (factor === 'category' || factor === 'rate' || factor === 'weight' || factor === 'charges')) return false;
    if (factor === 'category') return moved(inputs);
    // After a move, the rate and charges are the new category's.
    if (moved(inputs) && (factor === 'rate' || factor === 'charges')) return false;
    if (JSON.stringify(part(inputs.before, factor)) === JSON.stringify(part(inputs.after, factor))) return false;
    // A typed price is never rounded to the step, and the total after GST is always to the whole rupee.
    return !(typed && factor === 'rounding');
  });
  // A setting that makes no difference with any selection of the others is not a cause.
  const relevant = changed.filter((factor) =>
    selections(changed.filter((other) => other !== factor)).some(
      (others) => priceWith(inputs, others) !== priceWith(inputs, [...others, factor]),
    ),
  );
  const without = (factor: Factor) => priceWith(inputs, relevant.filter((other) => other !== factor));
  // Needed: leaving it out gives a different price.
  const needed = relevant.filter((factor) => without(factor) !== after);
  if (needed.length > 0 && priceWith(inputs, needed) === after) return needed;
  // Otherwise more than one change would each have been enough: name all that do something.
  const doing = relevant.filter((factor) => needed.includes(factor) || priceWith(inputs, [factor]) !== before);
  return doing.length > 0 && priceWith(inputs, doing) === after ? doing : relevant;
}

const direction = (from: number, to: number) => (to > from ? 'up' : 'down');

function chargeCause(before: ChargeLine[], after: ChargeLine[]): string {
  const old = new Map(before.map((line) => [line.id, line]));
  const kept = new Set(after.map((line) => line.id));
  const amount = (line: ChargeLine) => JSON.stringify(amountParts([line]));
  const added = after.filter((line) => !old.has(line.id));
  const removed = before.filter((line) => !kept.has(line.id));
  const edited = after.filter((line) => old.has(line.id) && amount(old.get(line.id)!) !== amount(line));
  const count = added.length + removed.length + edited.length;
  // The charges that stay, in the order each list has them.
  const stayed = (lines: ChargeLine[], also: { has(id: string): boolean }) =>
    JSON.stringify(lines.filter((line) => also.has(line.id)).map((line) => line.id));
  const reordered = stayed(before, kept) !== stayed(after, old);
  if (count === 0) return 'The order of the charges changed';
  // With a new order as well, no single charge can be given the credit.
  if (count > 1 || reordered) return 'The charges changed';
  const [line] = [...added, ...removed, ...edited];
  const what = added.length ? 'was added' : removed.length ? 'was removed' : 'changed';
  return `The charge “${line!.name}” ${what}`;
}

function factorName(factor: Factor, method: PriceInput['method']): string {
  const names: Record<Factor, string> = {
    category: 'the silver category',
    rate: 'the silver rate',
    weight: 'the weight',
    charges: 'the charges',
    typed: method === 'calculator' ? 'your own price' : 'the price',
    rounding: 'rounding',
    gst: 'GST',
  };
  return names[factor];
}

const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

function sentence(inputs: ChangeInputs, before: number, after: number): string {
  const verb = after > before ? 'rose' : 'fell';
  const by = formatRupees(Math.abs(after - before));
  const next = calculator(inputs.after);
  const previous = calculator(inputs.before);
  const sameWeight = next?.weightCentigrams && next.weightCentigrams === previous?.weightCentigrams;
  const piece = sameWeight ? `this ${weightText(next.weightCentigrams!)} g piece` : 'this price';
  const ending = (subject: string) => `${subject} ${verb} by ${by}.`;

  const found = causes(inputs, before, after);
  if (found.length !== 1) {
    const names = list(found.map((factor) => factorName(factor, inputs.after.method)));
    return `Several things changed${names ? ` (${names})` : ''}, and ${ending(piece)}`;
  }

  switch (found[0]!) {
    case 'category':
      // Says where the price comes from now: the category itself may also have been edited since.
      return `This piece is now priced from “${inputs.category!.after.name}”, so ${ending(piece)}`;
    case 'rate': {
      const [from, to] = [previous!.ratePaisePerGram!, next!.ratePaisePerGram!];
      return `Silver went ${direction(from, to)} ${formatRupees(Math.abs(to - from))} per gram, so ${ending(piece)}`;
    }
    case 'weight': {
      const [from, to] = [previous!.weightCentigrams!, next!.weightCentigrams!];
      return `The weight went ${direction(from, to)} from ${weightText(from)} g to ${weightText(to)} g, so ${ending('this price')}`;
    }
    case 'charges':
      return `${chargeCause(previous!.lines, next!.lines)}, so ${ending(piece)}`;
    case 'typed': {
      const [from, to] = [inputs.before.typedPricePaise, inputs.after.typedPricePaise];
      if (inputs.after.method === 'piece_rate') {
        return `You changed the price from ${formatRupees(from!)} to ${formatRupees(to!)}, so ${ending('this price')}`;
      }
      if (to === undefined) return `Your own price was removed, so the calculated price applies: ${ending('this price')}`;
      const said = from === undefined ? `You typed your own price, ${formatRupees(to)}` : `You changed your own price from ${formatRupees(from)} to ${formatRupees(to)}`;
      return `${said}, so ${ending('this price')}`;
    }
    case 'rounding':
      return `The rounding rule changed, so ${ending(piece)}`;
    case 'gst': {
      const [from, to] = [inputs.before.gst, inputs.after.gst];
      const said = !to.enabled
        ? 'GST was switched off'
        : !from.enabled
          ? `GST at ${formatPercent(to.rateBasisPoints)} was switched on`
          : `The GST rate changed from ${formatPercent(from.rateBasisPoints)} to ${formatPercent(to.rateBasisPoints)}`;
      return `${said}, so ${ending(piece)}`;
    }
  }
}

export function explainChange(row: ExplainedRow): string {
  const before = finalOf(row.before);
  if (!row.after.ok) {
    const problem = plainProblem(row.after);
    return before === null
      ? `There is no price yet. ${problem}`
      : `No new price can be worked out. ${problem} The saved price, ${formatRupees(before)}, stays.`;
  }
  const after = row.after.finalPaise;
  if (before === null) return `There was no saved price. With your changes it is ${formatRupees(after)}.`;
  if (after === before) {
    const calculated = finalOf(row.proposed);
    return row.handSet && calculated !== null && calculated !== after
      ? `The price stays ${formatRupees(after)} because it is your own price. The calculated price is now ${formatRupees(calculated)}.`
      : `The price has not changed: it is still ${formatRupees(after)}.`;
  }
  if (!row.inputs) {
    const verb = after > before ? 'rose' : 'fell';
    return `The price ${verb} by ${formatRupees(Math.abs(after - before))}, from ${formatRupees(before)} to ${formatRupees(after)}.`;
  }
  return sentence(row.inputs, before, after);
}
