import type { CalculatorInput, PieceRateInput, PriceInput, RoundingRule } from '@argiva/pricing';
import { describe, expect, it } from 'vitest';
import { adjustPrice, reviewPrice } from './price-changes';
import { MAX_AMOUNT_PAISE, savedPriceFrom, type SavedPrice } from './products';

const step100: RoundingRule = { stepPaise: 100, mode: 'nearest' };
const gstOff = { enabled: false, rateBasisPoints: 300 };
const gstOn = { enabled: true, rateBasisPoints: 300 };

describe('changing a price by an amount or a percentage', () => {
  it('adds a percentage and rounds to the step', () => {
    expect(adjustPrice(10000, { kind: 'percent', basisPoints: 1000 }, step100)).toBe(11000);
    expect(adjustPrice(10050, { kind: 'percent', basisPoints: -5000 }, { stepPaise: 1000, mode: 'nearest' })).toBe(5000);
    expect(adjustPrice(10000, { kind: 'percent', basisPoints: 1 }, { stepPaise: 1000, mode: 'up' })).toBe(11000);
    expect(adjustPrice(10000, { kind: 'percent', basisPoints: 100 }, { stepPaise: 1000, mode: 'up' })).toBe(11000);
  });

  it('rounds a percentage half up to a paisa before the step', () => {
    // 3 paise less 50% is 1.5 paise, which is 2 paise before the step.
    expect(adjustPrice(3, { kind: 'percent', basisPoints: -5000 }, step100)).toBe(100);
  });

  it('adds an amount without rounding', () => {
    expect(adjustPrice(10000, { kind: 'amount', paise: 1234 }, { stepPaise: 5000, mode: 'up' })).toBe(11234);
    expect(adjustPrice(10000, { kind: 'amount', paise: -1 }, step100)).toBe(9999);
  });

  it('gives nothing when the result is not from 1 paisa to the maximum', () => {
    expect(adjustPrice(10000, { kind: 'percent', basisPoints: -10000 }, step100)).toBeNull();
    expect(adjustPrice(10000, { kind: 'percent', basisPoints: -20000 }, step100)).toBeNull();
    expect(adjustPrice(500, { kind: 'amount', paise: -600 }, step100)).toBeNull();
    expect(adjustPrice(500, { kind: 'amount', paise: -500 }, step100)).toBeNull();
    expect(adjustPrice(MAX_AMOUNT_PAISE, { kind: 'amount', paise: 1 }, step100)).toBeNull();
    expect(adjustPrice(MAX_AMOUNT_PAISE, { kind: 'percent', basisPoints: 1000 }, step100)).toBeNull();
    expect(adjustPrice(MAX_AMOUNT_PAISE, { kind: 'amount', paise: 0 }, step100)).toBe(MAX_AMOUNT_PAISE);
  });

  it('gives nothing for amounts that are not whole numbers', () => {
    expect(adjustPrice(10000, { kind: 'amount', paise: 0.5 }, step100)).toBeNull();
    expect(adjustPrice(10000, { kind: 'percent', basisPoints: 0.5 }, step100)).toBeNull();
    expect(adjustPrice(0.5, { kind: 'amount', paise: 1 }, step100)).toBeNull();
  });

  it('gives a valid price for a tiny change to a tiny price', () => {
    expect(adjustPrice(1, { kind: 'percent', basisPoints: -1 }, step100)).toBe(100);
  });
});

const line = { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true } as const;
const calculator = (changes: Partial<CalculatorInput> = {}): CalculatorInput => ({
  method: 'calculator',
  weightCentigrams: 500,
  ratePaisePerGram: 10000,
  lines: [line],
  rounding: step100,
  gst: gstOff,
  ...changes,
});
const pieceRate = (changes: Partial<PieceRateInput> = {}): PieceRateInput => ({
  method: 'piece_rate',
  rounding: step100,
  gst: gstOff,
  typedPricePaise: 50000,
  ...changes,
});

function saved(input: PriceInput): SavedPrice {
  const worked = savedPriceFrom(input);
  if (!worked.ok) throw new Error(worked.reason);
  return worked.price;
}

describe('reviewing a saved price against today', () => {
  it('does not list a price whose inputs are unchanged', () => {
    expect(reviewPrice(saved(calculator()), calculator())).toEqual({ listed: false });
  });

  it('lists a calculated price whose price moved, ticked', () => {
    const review = reviewPrice(saved(calculator()), calculator({ ratePaisePerGram: 11000 }));
    expect(review).toMatchObject({ listed: true, handSet: false, kept: null, selected: true });
    if (!review.listed || !review.calculated.ok) throw new Error('expected a price');
    expect(review.calculated.finalPaise).toBe(85000);
  });

  it('does not list a new rate that comes to the same final price', () => {
    const before = calculator({ ratePaisePerGram: 10000, weightCentigrams: 500 });
    // 500 cg x 10001 paise = 50005 paise of silver; plus 30000 is 80005, which rounds to 80000 as before.
    expect(reviewPrice(saved(before), calculator({ ratePaisePerGram: 10001 }))).toEqual({ listed: false });
  });

  it('does not list a hand-set price whose inputs are unchanged', () => {
    const own = saved(calculator({ typedPricePaise: 90000 }));
    expect(own.handSet).toBe(true);
    expect(reviewPrice(own, calculator())).toEqual({ listed: false });
  });

  it('lists a hand-set price when its inputs changed, unticked, keeping the typed price', () => {
    const own = saved(calculator({ typedPricePaise: 90000, gst: gstOn }));
    const review = reviewPrice(own, calculator({ ratePaisePerGram: 11000, gst: gstOn }));
    expect(review).toMatchObject({ listed: true, handSet: true, selected: false });
    if (!review.listed || !review.kept?.ok || !review.calculated.ok) throw new Error('expected prices');
    expect(review.kept.chosenPaise).toBe(90000);
    expect(review.kept.finalPaise).toBe(92700);
    expect(review.calculated.chosenPaise).toBe(85000);
  });

  it('keeps a hand-set price as typed with a changed rounding rule or GST', () => {
    const own = saved(calculator({ typedPricePaise: 90000 }));
    const review = reviewPrice(own, calculator({ gst: gstOn }));
    expect(review).toMatchObject({ listed: true, handSet: true, selected: false });
    if (!review.listed || !review.kept?.ok) throw new Error('expected a kept price');
    expect(review.kept.finalPaise).toBe(92700);
  });

  it('lists a piece rate price when GST is switched on, ticked', () => {
    const own = saved(pieceRate());
    const review = reviewPrice(own, pieceRate({ typedPricePaise: own.beforeGstPaise, gst: gstOn }));
    expect(review).toMatchObject({ listed: true, handSet: false, selected: true });
    if (!review.listed || !review.calculated.ok) throw new Error('expected a price');
    expect(review.calculated.finalPaise).toBe(51500);
  });

  it('lists a calculated price when GST is switched on or its rate changes, even if the final price is the same', () => {
    const round10 = { stepPaise: 1000, mode: 'nearest' } as const;
    const tiny = (gst: typeof gstOn) => pieceRate({ typedPricePaise: 1000, rounding: round10, gst });
    // Rs 10 with 3% GST is Rs 10.30, which rounds to Rs 10: the same amount, but GST is now on.
    const off = saved(tiny(gstOff));
    const switchedOn = reviewPrice(off, tiny(gstOn));
    expect(switchedOn).toMatchObject({ listed: true, selected: true });
    if (!switchedOn.listed || !switchedOn.calculated.ok) throw new Error('expected a price');
    expect(switchedOn.calculated.finalPaise).toBe(off.finalPaise);
    const on = saved(tiny(gstOn));
    expect(reviewPrice(on, tiny({ enabled: true, rateBasisPoints: 310 }))).toMatchObject({ listed: true });
    expect(reviewPrice(on, tiny(gstOn))).toEqual({ listed: false });
    // With GST off, its rate means nothing.
    expect(reviewPrice(off, tiny({ enabled: false, rateBasisPoints: 500 }))).toEqual({ listed: false });
  });

  it('lists a price that can no longer be worked out, unticked', () => {
    const review = reviewPrice(saved(calculator()), calculator({ ratePaisePerGram: undefined }));
    expect(review).toMatchObject({ listed: true, handSet: false, kept: null, selected: false });
    if (!review.listed) throw new Error('expected it listed');
    expect(review.calculated.ok).toBe(false);
  });

  it('leaves a price handSet even when its typed value now equals the suggestion', () => {
    const own = saved(calculator({ typedPricePaise: 90000 }));
    // The new rate makes the suggestion 90000 too (500 x 12000 = 60000, plus 30000).
    const review = reviewPrice(own, calculator({ ratePaisePerGram: 12000 }));
    expect(review).toMatchObject({ listed: true, handSet: true, selected: false });
    if (!review.listed || !review.calculated.ok) throw new Error('expected a price');
    expect(review.calculated.finalPaise).toBe(90000);
  });
});
