import { describe, expect, it } from 'vitest';
import { calculatePrice, comparePrices } from './index';
import type { CalculatorInput, PieceRateInput, PriceInput } from './index';

const kada = (changes: Partial<CalculatorInput> = {}): CalculatorInput => ({
  method: 'calculator',
  weightCentigrams: 2410,
  ratePaisePerGram: 10000,
  lines: [
    { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true },
    { id: 'making', name: 'Making charge', basis: 'per_gram', value: 2000, customerVisible: false },
  ],
  rounding: { stepPaise: 100, mode: 'nearest' },
  gst: { enabled: false, rateBasisPoints: 300 },
  ...changes,
});

const toeRing = (changes: Partial<PieceRateInput> = {}): PieceRateInput => ({
  method: 'piece_rate',
  typedPricePaise: 50000,
  rounding: { stepPaise: 100, mode: 'nearest' },
  gst: { enabled: false, rateBasisPoints: 300 },
  ...changes,
});

const gstOn = { enabled: true, rateBasisPoints: 300 };

function compareOne(before: PriceInput, after: PriceInput) {
  const [row] = comparePrices([{ id: 'item', before, after }]);
  if (!row) throw new Error('Expected a row.');
  return row;
}

describe('comparing prices after a change', () => {
  it('proposes and selects the new suggestion after a rate change', () => {
    expect(compareOne(kada(), kada({ ratePaisePerGram: 11000 }))).toMatchObject({
      id: 'item',
      before: { ok: true, finalPaise: 319200 },
      after: { ok: true, finalPaise: 343300 },
      proposed: { ok: true, finalPaise: 343300 },
      handSet: false,
      typedPriceAffected: false,
      changed: true,
      selectedByDefault: true,
    });
  });

  it('flags a typed price, leaves it unticked and still proposes the new price', () => {
    const typed = { typedPricePaise: 320000 };
    expect(compareOne(kada(typed), kada({ ...typed, ratePaisePerGram: 11000 }))).toMatchObject({
      before: { ok: true, finalPaise: 320000 },
      after: { ok: true, chosenPaise: 320000, suggestedPaise: 343300, finalPaise: 320000 },
      proposed: { ok: true, chosenPaise: 343300, handSet: false, finalPaise: 343300 },
      handSet: true,
      typedPriceAffected: false,
      changed: true,
      selectedByDefault: false,
    });
  });

  it('flags a typed price that matched the old suggestion but not the new one', () => {
    const typed = { typedPricePaise: 319200 };
    expect(compareOne(kada(typed), kada({ ...typed, ratePaisePerGram: 11000 }))).toMatchObject({
      before: { ok: true, handSet: false },
      handSet: true,
      selectedByDefault: false,
    });
  });

  it('does not flag a typed price that matches the new suggestion', () => {
    const typed = { typedPricePaise: 343300 };
    expect(compareOne(kada(typed), kada({ ...typed, ratePaisePerGram: 11000 }))).toMatchObject({
      before: { ok: true, handSet: true },
      handSet: false,
      changed: false,
      selectedByDefault: false,
    });
  });

  it('shows a typed price with GST added next to the proposed price with GST', () => {
    const typed = { typedPricePaise: 320000 };
    // 320000 plus 3% is 329600. 319200 plus 3% is 328776, which rounds to 328800.
    expect(compareOne(kada(typed), kada({ ...typed, gst: gstOn }))).toMatchObject({
      after: { ok: true, finalPaise: 329600 },
      proposed: { ok: true, finalPaise: 328800 },
      handSet: true,
      changed: true,
      selectedByDefault: false,
    });
  });

  it('marks a typed price whose own final amount moves', () => {
    const typed = { typedPricePaise: 326000 };
    const rounding = { stepPaise: 5000, mode: 'up' } as const;
    // Typed: 326000 plus 9780 rounds up to 340000. Suggested: 320000 plus 9600 rounds up to 330000.
    expect(compareOne(kada(typed), kada({ ...typed, gst: gstOn, rounding }))).toMatchObject({
      before: { ok: true, finalPaise: 326000 },
      after: { ok: true, finalPaise: 340000 },
      proposed: { ok: true, finalPaise: 330000 },
      handSet: true,
      typedPriceAffected: true,
      changed: true,
      selectedByDefault: false,
    });
  });

  it('marks an affected typed price even when ticking would change nothing', () => {
    const typed = { typedPricePaise: 328800 };
    // The suggestion with GST is 328800, the amount already saved. The typed price becomes 338700.
    expect(compareOne(kada(typed), kada({ ...typed, gst: gstOn }))).toMatchObject({
      before: { ok: true, finalPaise: 328800 },
      after: { ok: true, finalPaise: 338700 },
      proposed: { ok: true, finalPaise: 328800 },
      handSet: true,
      typedPriceAffected: true,
      changed: false,
      selectedByDefault: false,
    });
  });

  it('does not mark an item without a typed price, even when its price moves', () => {
    expect(compareOne(kada(), kada({ gst: gstOn }))).toMatchObject({
      handSet: false, typedPriceAffected: false, changed: true,
    });
  });

  it('does not mark a typed price that has no price before or after', () => {
    const none = kada({ typedPricePaise: 320000, ratePaisePerGram: undefined });
    expect(compareOne(none, none)).toMatchObject({
      handSet: true, typedPriceAffected: false, changed: false,
    });
  });

  it('leaves an item unticked when its price does not move', () => {
    expect(compareOne(kada(), kada())).toMatchObject({
      changed: false, selectedByDefault: false,
    });
  });

  it('compares final prices, so a small rate change lost in rounding is no change', () => {
    const rounding = { stepPaise: 5000, mode: 'up' } as const;
    // 319200 and 319441 both round up to 320000.
    expect(compareOne(kada({ rounding }), kada({ rounding, ratePaisePerGram: 10010 })))
      .toMatchObject({ changed: false, selectedByDefault: false });
  });

  it('keeps a piece rate price when its inputs are unchanged', () => {
    // A piece rate item has no rate of its own, so a rate change leaves its inputs as they were.
    const row = compareOne(toeRing(), toeRing());
    expect(row).toMatchObject({
      proposed: { ok: true, finalPaise: 50000 },
      handSet: false,
      changed: false,
      selectedByDefault: false,
    });
    expect(row.proposed).toEqual(row.after);
  });

  it('changes and selects a piece rate item when GST turns on', () => {
    const row = compareOne(toeRing(), toeRing({ gst: gstOn }));
    expect(row).toMatchObject({
      before: { ok: true, finalPaise: 50000 },
      proposed: { ok: true, chosenPaise: 50000, finalPaise: 51500 },
      handSet: false,
      changed: true,
      selectedByDefault: true,
    });
    expect(row.proposed).toEqual(row.after);
  });

  it('does not select an item whose new price needs a rate', () => {
    expect(compareOne(kada(), kada({ ratePaisePerGram: undefined }))).toMatchObject({
      proposed: { ok: false, reason: 'missing_rate' },
      handSet: false,
      changed: true,
      selectedByDefault: false,
    });
  });

  it('keeps the flag on a typed price when there is no new price to compare it with', () => {
    const typed = { typedPricePaise: 320000 };
    expect(compareOne(kada(typed), kada({ ...typed, ratePaisePerGram: undefined })))
      .toMatchObject({
        handSet: true, typedPriceAffected: true, changed: true, selectedByDefault: false,
      });
  });

  it('never ticks over a typed price that cannot be used', () => {
    expect(compareOne(kada(), kada({ typedPricePaise: 0, ratePaisePerGram: 11000 })))
      .toMatchObject({
        after: { ok: false, reason: 'invalid_input' },
        proposed: { ok: true, finalPaise: 343300 },
        handSet: true,
        selectedByDefault: false,
      });
  });

  it('selects an item that gains its first price', () => {
    expect(compareOne(kada({ ratePaisePerGram: undefined }), kada())).toMatchObject({
      before: { ok: false }, changed: true, selectedByDefault: true,
    });
  });

  it('is unchanged when there is no price before or after', () => {
    const none = kada({ ratePaisePerGram: undefined });
    expect(compareOne(none, none)).toMatchObject({ changed: false, selectedByDefault: false });
  });

  it('returns one row per item, in order, with the full results', () => {
    const items = [
      { id: 'b', before: kada(), after: kada({ ratePaisePerGram: 11000 }) },
      { id: 'a', before: toeRing(), after: toeRing() },
    ];
    const rows = comparePrices(items);
    expect(rows.map((row) => row.id)).toEqual(['b', 'a']);
    expect(rows[0]?.before).toEqual(calculatePrice(kada()));
    expect(rows[0]?.after).toEqual(calculatePrice(kada({ ratePaisePerGram: 11000 })));
    expect(comparePrices([])).toEqual([]);
  });

  it('leaves the given items untouched', () => {
    const items = [{
      id: 'item',
      before: kada({ typedPricePaise: 320000 }),
      after: kada({ typedPricePaise: 320000, ratePaisePerGram: 11000 }),
    }];
    const copy = structuredClone(items);
    comparePrices(items);
    expect(items).toEqual(copy);
  });
});
