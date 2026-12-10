import { describe, expect, it } from 'vitest';
import { calculatePrice } from './index';
import type { CalculatorInput, ChargeLine, PieceRateInput, PriceInput, PriceResult } from './index';

const design: ChargeLine = {
  id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true,
};
const making: ChargeLine = {
  id: 'making', name: 'Making charge', basis: 'per_gram', value: 2000, customerVisible: false,
};

const kada = (changes: Partial<CalculatorInput> = {}): CalculatorInput => ({
  method: 'calculator',
  weightCentigrams: 2410,
  ratePaisePerGram: 10000,
  lines: [design, making],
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

function priced(input: PriceInput): Extract<PriceResult, { ok: true }> {
  const result = calculatePrice(input);
  if (!result.ok) throw new Error(`Expected a price, got ${result.reason}: ${result.detail}`);
  return result;
}

describe('calculator items', () => {
  it('adds the silver value and each charge line into a suggested price', () => {
    expect(priced(kada())).toMatchObject({
      silverValuePaise: 241000,
      lines: [
        { id: 'design', name: 'Design charge', amountPaise: 30000, customerVisible: true },
        { id: 'making', name: 'Making charge', amountPaise: 48200, customerVisible: false },
      ],
      subtotalPaise: 319200,
      suggestedPaise: 319200,
      chosenPaise: 319200,
      handSet: false,
      gstPaise: 0,
      roundOffPaise: 0,
      finalPaise: 319200,
    });
  });

  it('uses a typed price instead of the suggestion and marks it as hand-set', () => {
    expect(priced(kada({ typedPricePaise: 320000 }))).toMatchObject({
      suggestedPaise: 319200, chosenPaise: 320000, handSet: true, finalPaise: 320000,
    });
  });

  it('is not hand-set when the typed price equals the suggestion', () => {
    expect(priced(kada({ typedPricePaise: 319200 })).handSet).toBe(false);
  });

  it('rounds the subtotal into the suggested price', () => {
    const oddPaisa: ChargeLine = { ...design, value: 30001 };
    const rounding = { stepPaise: 100, mode: 'up' } as const;
    expect(priced(kada({ lines: [oddPaisa, making], rounding }))).toMatchObject({
      subtotalPaise: 319201, suggestedPaise: 319300, finalPaise: 319300, handSet: false,
    });
  });

  it('charges a percentage of the silver value only', () => {
    const wastage: ChargeLine = {
      id: 'wastage', name: 'Wastage', basis: 'percent', value: 1000,
      percentOf: 'silver_value', customerVisible: true,
    };
    expect(priced(kada({ lines: [design, wastage] })).lines[1]?.amountPaise).toBe(24100);
  });

  it('charges a percentage of the silver value plus the lines above', () => {
    const extra: ChargeLine = {
      id: 'extra', name: 'Extra', basis: 'percent', value: 1000,
      percentOf: 'running_total', customerVisible: true,
    };
    const result = priced(kada({ lines: [design, extra, making] }));
    expect(result.lines[1]?.amountPaise).toBe(27100);
    expect(result.subtotalPaise).toBe(241000 + 30000 + 27100 + 48200);
  });

  it('rounds half a paisa up in the silver value', () => {
    const result = priced(kada({ weightCentigrams: 1, ratePaisePerGram: 50, lines: [] }));
    expect(result.silverValuePaise).toBe(1);
  });

  it('rounds half a paisa up in each charge line', () => {
    const lines: ChargeLine[] = [
      { id: 'a', name: 'A', basis: 'per_gram', value: 50, customerVisible: true },
      {
        id: 'b', name: 'B', basis: 'percent', value: 5000,
        percentOf: 'silver_value', customerVisible: true,
      },
    ];
    const result = priced(kada({ weightCentigrams: 1, ratePaisePerGram: 100, lines }));
    expect(result.lines.map((line) => line.amountPaise)).toEqual([1, 1]);
  });

  it('keeps exact paise when the working goes beyond the safe number range', () => {
    const result = priced(kada({
      weightCentigrams: 300_000_001, ratePaisePerGram: 3_000_000_001, lines: [],
    }));
    // 300000001 x 3000000001 = 900000003300000001, then divided by 100 and rounded half up.
    expect(result.silverValuePaise).toBe(9_000_000_033_000_000);
  });

  it('applies GST to the chosen price and records the rounding difference', () => {
    const gst = { enabled: true, rateBasisPoints: 300 };
    // 319200 plus 3% is 328776, which rounds to 328800.
    expect(priced(kada({ gst }))).toMatchObject({
      chosenPaise: 319200, gstPaise: 9576, roundOffPaise: 24, finalPaise: 328800,
    });
  });

  it('explains each line in plain words', () => {
    const lines: ChargeLine[] = [
      design,
      making,
      {
        id: 'a', name: 'A', basis: 'percent', value: 250,
        percentOf: 'silver_value', customerVisible: true,
      },
      {
        id: 'b', name: 'B', basis: 'percent', value: 1000,
        percentOf: 'running_total', customerVisible: true,
      },
    ];
    expect(priced(kada({ lines })).lines.map((line) => line.explanation)).toEqual([
      'Fixed charge of ₹300',
      '24.1 g × ₹20 per gram',
      '2.5% of the silver value (₹2,410)',
      '10% of the silver value and the lines above (₹3,252.25)',
    ]);
  });

  it('writes weights, paise and large amounts exactly', () => {
    const lines: ChargeLine[] = [
      { id: 'a', name: 'A', basis: 'per_gram', value: 5, customerVisible: true },
      { id: 'b', name: 'B', basis: 'fixed', value: 12345607, customerVisible: true },
      {
        id: 'c', name: 'C', basis: 'percent', value: 5,
        percentOf: 'silver_value', customerVisible: true,
      },
    ];
    const explain = (weightCentigrams: number) =>
      priced(kada({ weightCentigrams, lines })).lines.map((line) => line.explanation);
    expect(explain(1005)).toEqual([
      '10.05 g × ₹0.05 per gram',
      'Fixed charge of ₹1,23,456.07',
      '0.05% of the silver value (₹1,005)',
    ]);
    expect(explain(2400)[0]).toBe('24 g × ₹0.05 per gram');
  });
});

describe('changes to charge lines', () => {
  const polish: ChargeLine = {
    id: 'polish', name: 'Polish', basis: 'fixed', value: 5000, customerVisible: true,
  };

  it('changes the value of a line', () => {
    const result = priced(kada({ overrides: [{ kind: 'change', id: 'design', value: 40000 }] }));
    expect(result.lines[0]).toMatchObject({ id: 'design', amountPaise: 40000 });
    expect(result.subtotalPaise).toBe(329200);
  });

  it('removes a line', () => {
    const result = priced(kada({ overrides: [{ kind: 'remove', id: 'design' }] }));
    expect(result.lines.map((line) => line.id)).toEqual(['making']);
    expect(result.subtotalPaise).toBe(289200);
  });

  it('adds a line after the others', () => {
    const result = priced(kada({ overrides: [{ kind: 'add', line: polish }] }));
    expect(result.lines.map((line) => line.id)).toEqual(['design', 'making', 'polish']);
    expect(result.subtotalPaise).toBe(324200);
  });

  it('leaves the given lines untouched', () => {
    const input = kada({
      overrides: [
        { kind: 'change', id: 'design', value: 1 },
        { kind: 'remove', id: 'making' },
        { kind: 'add', line: polish },
      ],
    });
    const before = structuredClone(input);
    priced(input);
    expect(input).toEqual(before);
  });
});

describe('missing information', () => {
  const missing = (input: PriceInput) => {
    const result = calculatePrice(input);
    if (result.ok) return 'priced';
    expect(result.detail).toMatch(/^[A-Z].*\.$/);
    return result.reason;
  };

  it('asks for the weight', () => {
    expect(missing(kada({ weightCentigrams: undefined }))).toBe('missing_weight');
    expect(missing(kada({ weightCentigrams: 0 }))).toBe('missing_weight');
  });

  it('asks for the silver rate', () => {
    expect(missing(kada({ ratePaisePerGram: undefined }))).toBe('missing_rate');
    expect(missing(kada({ ratePaisePerGram: 0 }))).toBe('missing_rate');
  });

  it('gives no calculator price without a rate, even when a price was typed', () => {
    expect(missing(kada({ ratePaisePerGram: undefined, typedPricePaise: 320000 })))
      .toBe('missing_rate');
  });

  it('asks for the piece rate price', () => {
    expect(missing(toeRing({ typedPricePaise: undefined }))).toBe('missing_price');
    expect(missing(toeRing({ typedPricePaise: 0 }))).toBe('missing_price');
  });
});

describe('invalid input', () => {
  const line = (changes: Partial<ChargeLine>): ChargeLine => ({ ...design, ...changes });
  // Values the types forbid, as they could arrive from stored or typed data.
  const untyped = (value: unknown) => value as never;

  const cases: Array<[string, PriceInput]> = [
    ['negative weight', kada({ weightCentigrams: -1 })],
    ['part of a hundredth of a gram', kada({ weightCentigrams: 24.1 })],
    ['negative rate', kada({ ratePaisePerGram: -1 })],
    ['part of a paisa in the rate', kada({ ratePaisePerGram: 100.5 })],
    ['rate that is not a number', kada({ ratePaisePerGram: Number.NaN })],
    ['negative charge', kada({ lines: [line({ value: -1 })] })],
    ['part of a paisa in a charge', kada({ lines: [line({ value: 0.5 })] })],
    ['unsafe charge', kada({ lines: [line({ value: Number.MAX_SAFE_INTEGER + 1 })] })],
    ['percent without a base', kada({ lines: [line({ basis: 'percent' })] })],
    ['unknown percent base', kada({ lines: [line({ basis: 'percent', percentOf: untyped('all') })] })],
    ['unknown charge basis', kada({ lines: [line({ basis: untyped('per_piece') })] })],
    ['repeated line id', kada({ lines: [design, design] })],
    ['added line with a used id', kada({ overrides: [{ kind: 'add', line: design }] })],
    ['added line with a bad value', kada({ overrides: [{ kind: 'add', line: line({ id: 'x', value: -1 }) }] })],
    ['change to a bad value', kada({ overrides: [{ kind: 'change', id: 'design', value: -1 }] })],
    ['change to an unknown line', kada({ overrides: [{ kind: 'change', id: 'nope', value: 1 }] })],
    ['removal of an unknown line', kada({ overrides: [{ kind: 'remove', id: 'nope' }] })],
    ['unknown kind of change', kada({ overrides: [untyped({ kind: 'swap', id: 'design' })] })],
    ['negative typed price', toeRing({ typedPricePaise: -1 })],
    ['part of a paisa in a typed price', toeRing({ typedPricePaise: 500.5 })],
    ['zero typed price on a calculator item', kada({ typedPricePaise: 0 })],
    ['unknown rounding step', toeRing({ rounding: { stepPaise: untyped(0), mode: 'nearest' } })],
    ['unknown rounding mode', toeRing({ rounding: { stepPaise: 100, mode: untyped('down') } })],
    ['negative GST rate', toeRing({ gst: { enabled: true, rateBasisPoints: -1 } })],
    ['part of a basis point of GST', toeRing({ gst: { enabled: true, rateBasisPoints: 2.5 } })],
    ['unknown pricing method', untyped({ ...toeRing(), method: 'auction' })],
    ['a price that comes to nothing', kada({ weightCentigrams: 1, ratePaisePerGram: 49, lines: [] })],
    ['silver value too large', kada({
      weightCentigrams: Number.MAX_SAFE_INTEGER, ratePaisePerGram: 101, lines: [],
    })],
    ['charge line too large', kada({
      weightCentigrams: Number.MAX_SAFE_INTEGER,
      ratePaisePerGram: 1,
      lines: [line({ basis: 'per_gram', value: 101 })],
    })],
    ['subtotal too large', kada({ lines: [line({ value: Number.MAX_SAFE_INTEGER })] })],
    ['rounded suggestion too large', kada({
      weightCentigrams: 100, ratePaisePerGram: Number.MAX_SAFE_INTEGER, lines: [],
    })],
    ['GST too large', toeRing({
      typedPricePaise: Number.MAX_SAFE_INTEGER,
      gst: { enabled: true, rateBasisPoints: 20_000 },
    })],
    ['final amount too large', toeRing({
      typedPricePaise: Number.MAX_SAFE_INTEGER,
      gst: { enabled: true, rateBasisPoints: 300 },
    })],
  ];

  it.each(cases)('rejects %s', (_name, input) => {
    const result = calculatePrice(input);
    expect(result).toMatchObject({ ok: false, reason: 'invalid_input' });
    expect(result.ok ? '' : result.detail).toMatch(/^[A-Z].*\.$/);
  });
});

describe('piece rate items', () => {
  it('prices from the typed amount alone', () => {
    expect(priced(toeRing())).toEqual({
      ok: true,
      lines: [],
      silverValuePaise: null,
      suggestedPaise: null,
      subtotalPaise: null,
      chosenPaise: 50000,
      handSet: false,
      gstPaise: 0,
      roundOffPaise: 0,
      finalPaise: 50000,
    });
  });

  it('adds GST and rounds the final amount', () => {
    expect(priced(toeRing({ gst: { enabled: true, rateBasisPoints: 300 } }))).toMatchObject({
      gstPaise: 1500, roundOffPaise: 0, finalPaise: 51500,
    });
  });

  it('charges exactly the typed price when GST is off, whatever the rounding step', () => {
    const rounding = { stepPaise: 5000, mode: 'nearest' } as const;
    expect(priced(toeRing({ typedPricePaise: 50500, rounding })).finalPaise).toBe(50500);
    expect(priced(toeRing({ typedPricePaise: 2000, rounding })).finalPaise).toBe(2000);
  });

  it('rounds the amount after GST to a whole rupee, whatever the rounding rule', () => {
    const gst = { enabled: true, rateBasisPoints: 300 };
    const rounding = { stepPaise: 5000, mode: 'nearest' } as const;
    // ₹121 + 3% GST is ₹124.63, a whole rupee is ₹125, not the ₹50 step.
    const result = priced(toeRing({ typedPricePaise: 12100, gst, rounding }));
    expect(result).toMatchObject({ chosenPaise: 12100, gstPaise: 363, roundOffPaise: 37, finalPaise: 12500 });
    for (const typed of [1, 49, 50, 12100, 50100, 99999]) {
      const each = priced(toeRing({ typedPricePaise: typed, gst, rounding }));
      if (!each.ok) throw new Error('expected a price');
      expect(each.finalPaise % 100).toBe(0);
      expect(each.finalPaise).toBe(each.chosenPaise + each.gstPaise + each.roundOffPaise);
    }
  });

  it('suggests with the rounding rule and adds GST as whole rupees', () => {
    const gst = { enabled: true, rateBasisPoints: 300 };
    const silverOnly = (rounding: CalculatorInput['rounding'], on = gst) =>
      priced(kada({ weightCentigrams: 100, ratePaisePerGram: 12100, lines: [], rounding, gst: on }));
    // A suggestion of ₹121 with a ₹50 step is ₹100; 3% GST makes ₹103.
    expect(silverOnly({ stepPaise: 5000, mode: 'nearest' })).toMatchObject({
      suggestedPaise: 10000, chosenPaise: 10000, gstPaise: 300, roundOffPaise: 0, finalPaise: 10300,
    });
    // A ₹10 step rounded up makes ₹130.
    expect(silverOnly({ stepPaise: 1000, mode: 'up' }, { ...gst, enabled: false }).finalPaise).toBe(13000);
  });

  it('keeps the typed price exactly, paise included, when GST is off', () => {
    expect(priced(toeRing({ typedPricePaise: 12150 })).finalPaise).toBe(12150);
  });

  it('rounds half a paisa of GST up and allows a negative round-off', () => {
    const gst = { enabled: true, rateBasisPoints: 300 };
    // 3% of 50 paise is 1.5 paise; 52 paise rounds up to one whole step.
    expect(priced(toeRing({ typedPricePaise: 50, gst }))).toMatchObject({
      gstPaise: 2, roundOffPaise: 48, finalPaise: 100,
    });
    // 3% of 50100 is 1503; 51603 rounds down to 51600.
    expect(priced(toeRing({ typedPricePaise: 50100, gst }))).toMatchObject({
      gstPaise: 1503, roundOffPaise: -3, finalPaise: 51600,
    });
  });
});
