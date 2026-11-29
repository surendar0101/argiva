import { calculatePrice } from './calculate';
import type { PriceInput, PriceResult } from './types';

export interface ComparisonItem {
  id: string;
  before: PriceInput;
  after: PriceInput;
}

/** An unticked row keeps its saved price, `before`: nothing changes until it is published. */
export interface ComparisonRow {
  id: string;
  before: PriceResult;
  /** Your typed price under the new settings. */
  after: PriceResult;
  /** The new price if ticked: the new settings with a calculator item's typed price dropped. */
  proposed: PriceResult;
  /** The item has its own typed price, which must not be replaced without being asked. */
  handSet: boolean;
  /** A hand-set item whose `after` final amount differs from `before`. */
  typedPriceAffected: boolean;
  /** The price changes if the row is ticked: `proposed` differs from `before`. */
  changed: boolean;
  selectedByDefault: boolean;
}

const finalOf = (result: PriceResult): number | null => (result.ok ? result.finalPaise : null);

function compareItem({ id, before: oldInput, after: newInput }: ComparisonItem): ComparisonRow {
  const before = calculatePrice(oldInput);
  const after = calculatePrice(newInput);
  // A piece rate price is only ever typed, so there is nothing else to propose.
  const proposed = newInput.method === 'calculator'
    ? calculatePrice({ ...newInput, typedPricePaise: undefined })
    : after;
  // A typed price that cannot be checked against a new suggestion counts as hand-set too.
  const handSet = newInput.method === 'calculator'
    && newInput.typedPricePaise !== undefined
    && (!after.ok || after.handSet);
  const changed = finalOf(before) !== finalOf(proposed);
  return {
    id,
    before,
    after,
    proposed,
    handSet,
    typedPriceAffected: handSet && finalOf(before) !== finalOf(after),
    changed,
    selectedByDefault: changed && !handSet && proposed.ok,
  };
}

/** Shows each item's price before and after a settings change, in the order given. */
export function comparePrices(items: ComparisonItem[]): ComparisonRow[] {
  return items.map(compareItem);
}
