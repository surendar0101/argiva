import { comparePrices, type CalculatorInput, type ChargeLine, type PieceRateInput, type PriceInput } from '@argiva/pricing';
import { describe, expect, it } from 'vitest';
import { explainChange, plainProblem } from './explain-change';

const lines: ChargeLine[] = [
  { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true },
  { id: 'making', name: 'Making charge', basis: 'per_gram', value: 2000, customerVisible: true },
];
const kada: CalculatorInput = {
  method: 'calculator',
  weightCentigrams: 2410,
  ratePaisePerGram: 10000,
  lines,
  rounding: { stepPaise: 100, mode: 'nearest' },
  gst: { enabled: false, rateBasisPoints: 300 },
};
const ring: PieceRateInput = { method: 'piece_rate', typedPricePaise: 50000, rounding: kada.rounding, gst: kada.gst };
const on = { enabled: true, rateBasisPoints: 300 };

function say(before: PriceInput, after: PriceInput): string {
  const [row] = comparePrices([{ id: 'x', before, after }]);
  return explainChange({ ...row!, inputs: { before, after } });
}
const design = (value: number) => [{ ...lines[0]!, value }, lines[1]!];

describe('one thing changed', () => {
  it.each<[string, PriceInput, PriceInput, string]>([
    ['rate up', kada, { ...kada, ratePaisePerGram: 11000 }, 'Silver went up ₹10 per gram, so this 24.1 g piece rose by ₹241.'],
    ['rate down', kada, { ...kada, ratePaisePerGram: 9000 }, 'Silver went down ₹10 per gram, so this 24.1 g piece fell by ₹241.'],
    ['weight up', kada, { ...kada, weightCentigrams: 2500 }, 'The weight went up from 24.1 g to 25 g, so this price rose by ₹108.'],
    ['weight down', kada, { ...kada, weightCentigrams: 2310 }, 'The weight went down from 24.1 g to 23.1 g, so this price fell by ₹120.'],
    ['a charge', kada, { ...kada, lines: design(40000) }, 'The charge “Design charge” changed, so this 24.1 g piece rose by ₹100.'],
    ['a charge added', kada, { ...kada, lines: [...lines, { id: 'p', name: 'Polish', basis: 'fixed', value: 5000, customerVisible: true }] }, 'The charge “Polish” was added, so this 24.1 g piece rose by ₹50.'],
    ['a charge removed', kada, { ...kada, lines: [lines[1]!] }, 'The charge “Design charge” was removed, so this 24.1 g piece fell by ₹300.'],
    ['several charges', kada, { ...kada, lines: [] }, 'The charges changed, so this 24.1 g piece fell by ₹782.'],
    ['a typed price', kada, { ...kada, typedPricePaise: 350000 }, 'You typed your own price, ₹3,500, so this price rose by ₹308.'],
    ['another typed price', { ...kada, typedPricePaise: 320000 }, { ...kada, typedPricePaise: 330000 }, 'You changed your own price from ₹3,200 to ₹3,300, so this price rose by ₹100.'],
    ['typed price removed', { ...kada, typedPricePaise: 320000 }, kada, 'Your own price was removed, so the calculated price applies: this price fell by ₹8.'],
    ['piece price', ring, { ...ring, typedPricePaise: 45000 }, 'You changed the price from ₹500 to ₹450, so this price fell by ₹50.'],
    ['rounding', kada, { ...kada, rounding: { stepPaise: 5000, mode: 'up' } }, 'The rounding rule changed, so this 24.1 g piece rose by ₹8.'],
    ['GST on', kada, { ...kada, gst: on }, 'GST at 3% was switched on, so this 24.1 g piece rose by ₹96.'],
    ['GST off', { ...kada, gst: on }, kada, 'GST was switched off, so this 24.1 g piece fell by ₹96.'],
    ['GST rate', { ...kada, gst: on }, { ...kada, gst: { enabled: true, rateBasisPoints: 500 } }, 'The GST rate changed from 3% to 5%, so this 24.1 g piece rose by ₹64.'],
    ['GST on a piece', ring, { ...ring, gst: on }, 'GST at 3% was switched on, so this price rose by ₹15.'],
  ])('%s', (_what, before, after, words) => {
    expect(say(before, after)).toBe(words);
  });

  it('the order of charges', () => {
    const percent: ChargeLine = { id: 'm', name: 'Margin', basis: 'percent', value: 1000, percentOf: 'running_total', customerVisible: false };
    expect(say({ ...kada, lines: [...lines, percent] }, { ...kada, lines: [percent, ...lines] })).toBe(
      'The order of the charges changed, so this 24.1 g piece fell by ₹78.',
    );
  });
});

describe('only what made the difference is named', () => {
  it('ignores a rate change under a price typed afresh', () => {
    expect(say(kada, { ...kada, ratePaisePerGram: 11000, typedPricePaise: 350000 })).toBe(
      'You typed your own price, ₹3,500, so this price rose by ₹308.',
    );
  });

  it('ignores a rate change even when the typed price equals the new calculated one', () => {
    expect(say(kada, { ...kada, ratePaisePerGram: 11000, typedPricePaise: 343300 })).toBe(
      'You typed your own price, ₹3,433, so this price rose by ₹241.',
    );
  });

  it('ignores a rounding change that moves nothing', () => {
    expect(say(kada, { ...kada, ratePaisePerGram: 11000, rounding: { stepPaise: 100, mode: 'up' } })).toBe(
      'Silver went up ₹10 per gram, so this 24.1 g piece rose by ₹241.',
    );
  });

  it('ignores a GST rate change while GST is off', () => {
    expect(say(kada, { ...kada, ratePaisePerGram: 11000, gst: { enabled: false, rateBasisPoints: 1800 } })).toBe(
      'Silver went up ₹10 per gram, so this 24.1 g piece rose by ₹241.',
    );
  });

  it('ignores a charge renamed or hidden from customers', () => {
    const renamed = [{ ...lines[0]!, name: 'Art', customerVisible: false }, lines[1]!];
    expect(say(kada, { ...kada, lines: renamed, ratePaisePerGram: 11000 })).toMatch(/^Silver went up/);
  });

  it('names several things that each mattered', () => {
    expect(say(kada, { ...kada, ratePaisePerGram: 11000, gst: on })).toBe(
      'Several things changed (the silver rate and GST), and this 24.1 g piece rose by ₹344.',
    );
    expect(say(kada, { ...kada, ratePaisePerGram: 11000, weightCentigrams: 2500, lines: design(0) })).toBe(
      'Several things changed (the silver rate, the weight and the charges), and this price rose by ₹58.',
    );
  });

  it('names both when either one alone would have given the new price', () => {
    // ₹100.20 per gram rounds to ₹3,200, and so does rounding ₹3,192 up to the next ₹10.
    const before: CalculatorInput = { ...kada, rounding: { stepPaise: 1000, mode: 'nearest' } };
    const words = say(before, { ...before, ratePaisePerGram: 10020, rounding: { stepPaise: 1000, mode: 'up' } });
    expect(words).toBe('Several things changed (the silver rate and rounding), and this 24.1 g piece rose by ₹10.');
  });

  it('removing an own price while the rate rose names both', () => {
    expect(say({ ...kada, typedPricePaise: 320000 }, { ...kada, ratePaisePerGram: 11000 })).toBe(
      'Several things changed (the silver rate and your own price), and this 24.1 g piece rose by ₹233.',
    );
  });
});

describe('a piece moved to another category', () => {
  const antique: CalculatorInput = { ...kada, ratePaisePerGram: 12000 };
  const moved = (before: CalculatorInput, after: CalculatorInput) => {
    const [row] = comparePrices([{ id: 'x', before, after }]);
    const category = { before: { id: 'a', name: 'Practice 92.5' }, after: { id: 'b', name: 'Antique' } };
    return explainChange({ ...row!, inputs: { before, after, category } });
  };

  it.each<[string, CalculatorInput, string]>([
    ['a dearer rate', antique, 'This piece is now priced from “Antique”, so this 24.1 g piece rose by ₹482.'],
    ['no charges', { ...kada, lines: [] }, 'This piece is now priced from “Antique”, so this 24.1 g piece fell by ₹782.'],
    ['other charges and rate', { ...antique, lines: design(40000) }, 'This piece is now priced from “Antique”, so this 24.1 g piece rose by ₹582.'],
  ])('with %s says which category now prices it, not that silver or charges changed', (_what, after, words) => {
    expect(moved(kada, after)).toBe(words);
  });

  it('names the move along with anything else that mattered', () => {
    expect(moved(kada, { ...antique, gst: on })).toBe(
      'Several things changed (the silver category and GST), and this 24.1 g piece rose by ₹592.',
    );
  });

  it('leaves out a move that made no difference', () => {
    expect(moved(kada, { ...kada, weightCentigrams: 2500 })).toBe(
      'The weight went up from 24.1 g to 25 g, so this price rose by ₹108.',
    );
    expect(moved(kada, { ...antique, typedPricePaise: 350000 })).toBe(
      'You typed your own price, ₹3,500, so this price rose by ₹308.',
    );
  });
});

describe('charges reordered as well as changed', () => {
  const margin: ChargeLine = { id: 'm', name: 'Margin', basis: 'percent', value: 1000, percentOf: 'running_total', customerVisible: false };
  const before: CalculatorInput = { ...kada, lines: [lines[0]!, margin] };

  it('does not blame the one charge that was edited', () => {
    const after = { ...before, lines: [margin, { ...lines[0]!, value: 30100 }] };
    expect(say(before, after)).toBe('The charges changed, so this 24.1 g piece fell by ₹29.');
  });

  it('does not blame a charge that was added at nothing', () => {
    const nothing: ChargeLine = { id: 'p', name: 'Polish', basis: 'fixed', value: 0, customerVisible: true };
    expect(say(before, { ...before, lines: [margin, lines[0]!, nothing] })).toBe(
      'The charges changed, so this 24.1 g piece fell by ₹30.',
    );
  });

  it('does not blame a removed charge when the others were swapped', () => {
    const three: CalculatorInput = { ...kada, lines: [lines[0]!, margin, lines[1]!] };
    expect(say(three, { ...three, lines: [margin, lines[0]!] })).toMatch(/^The charges changed, so /);
  });
});

describe('a change that never affects the price', () => {
  it('is left out even when several others only matter together', () => {
    const before: CalculatorInput = {
      ...kada,
      weightCentigrams: 2110,
      ratePaisePerGram: 9723,
      lines: [{ id: 'd', name: 'Design', basis: 'fixed', value: 1000, customerVisible: true }],
      rounding: { stepPaise: 1000, mode: 'nearest' },
      gst: on,
    };
    const after: CalculatorInput = {
      ...before,
      weightCentigrams: 2106,
      ratePaisePerGram: 9693,
      lines: [{ ...before.lines[0]!, value: 662 }],
      // 3.01% is absorbed by rounding to ₹10, whatever else changes.
      gst: { enabled: true, rateBasisPoints: 301 },
    };
    expect(say(before, after)).toBe(
      'Several things changed (the silver rate, the weight and the charges), and this price fell by ₹10.',
    );
  });
});

describe('no difference', () => {
  it('says nothing changed, giving no cause', () => {
    expect(say(kada, kada)).toBe('The price has not changed: it is still ₹3,192.');
    expect(say(ring, { ...ring, rounding: { stepPaise: 5000, mode: 'up' } })).toBe('The price has not changed: it is still ₹500.');
  });

  it('says so when changes cancel each other', () => {
    expect(say(kada, { ...kada, ratePaisePerGram: 11000, lines: design(5900) })).toBe('The price has not changed: it is still ₹3,192.');
  });

  it('says an own price stays, with the calculated price', () => {
    const before = { ...kada, typedPricePaise: 320000 };
    expect(say(before, { ...before, ratePaisePerGram: 11000 })).toBe(
      'The price stays ₹3,200 because it is your own price. The calculated price is now ₹3,433.',
    );
  });
});

describe('no price', () => {
  it.each<[string, PriceInput, string]>([
    ['no weight', { ...kada, weightCentigrams: undefined }, 'Add the weight.'],
    ['no rate', { ...kada, ratePaisePerGram: undefined }, 'Add the silver rate.'],
    ['too large', { ...kada, ratePaisePerGram: Number.MAX_SAFE_INTEGER }, 'The price is too large to work out exactly.'],
  ])('keeps the saved price with %s', (_what, after, problem) => {
    expect(say(kada, after)).toBe(`No new price can be worked out. ${problem} The saved price, ₹3,192, stays.`);
  });

  it('says a first price', () => {
    expect(say({ ...kada, weightCentigrams: undefined }, kada)).toBe('There was no saved price. With your changes it is ₹3,192.');
  });

  it('says when there is neither', () => {
    const none = { ...ring, typedPricePaise: undefined };
    expect(say(none, none)).toBe('There is no price yet. Type a price.');
  });

  it('never shows internal words', () => {
    expect(plainProblem({ ok: false, reason: 'invalid_input', detail: 'The GST rate must be a whole number of basis points, zero or more.' })).toBe(
      'The price cannot be worked out from these numbers. Check the weight, silver rate and charges.',
    );
  });
});

describe('a row on its own', () => {
  it('gives the difference without claiming a cause', () => {
    const [row] = comparePrices([{ id: 'x', before: kada, after: { ...kada, ratePaisePerGram: 11000 } }]);
    expect(explainChange(row!)).toBe('The price rose by ₹241, from ₹3,192 to ₹3,433.');
  });
});
