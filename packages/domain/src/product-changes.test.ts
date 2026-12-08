import type { PriceInput } from '@argiva/pricing';
import { describe, expect, it } from 'vitest';
import {
  codeInitials,
  copyName,
  freeProductCode,
  givesSizePriceToPieces,
  holdsStock,
  isSizeInUse,
  losesCharges,
  invalidTicks,
  isPutBack,
  isSamePrice,
  isWaitingForPrice,
  movedTo,
  planSizeValues,
  priceInputFrom,
  priceProblem,
  pricedSizeTouched,
  requestDiffers,
  settleSilver,
  stateAfterPieceChange,
  takesSizeWeights,
  waitsForSizePrice,
  workOutPrice,
} from './product-changes';
import { canonical } from './products';

const rounding = { stepPaise: 100, mode: 'nearest' } as const;
const gst = { enabled: false, rateBasisPoints: 300 };
const line = { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true } as const;
const silver = { ratePaisePerGram: 10000, lines: [line] };

describe('what a price is worked out from', () => {
  it('is only the settings and the typed price for piece rate', () => {
    const parts = { lineOverrides: [], size: { weightCentigrams: 500 }, piece: null };
    expect(priceInputFrom({ rounding, gst, silver: null }, parts, 5000)).toEqual({
      method: 'piece_rate',
      rounding,
      gst,
      typedPricePaise: 5000,
    });
  });

  it('takes the rate, charges, product then piece changes and the piece weight for the calculator', () => {
    const product = { kind: 'change', id: 'design', value: 1 } as const;
    const piece = { kind: 'remove', id: 'design' } as const;
    const input = priceInputFrom(
      { rounding, gst, silver },
      { lineOverrides: [product], size: { weightCentigrams: 500 }, piece: { weightCentigrams: 900, lineOverrides: [piece] } },
    );
    expect(input).toEqual({
      method: 'calculator',
      weightCentigrams: 900,
      ratePaisePerGram: 10000,
      lines: [line],
      overrides: [product, piece],
      rounding,
      gst,
    });
  });

  it('leaves a missing weight and empty changes out', () => {
    const input = priceInputFrom({ rounding, gst, silver }, { lineOverrides: [], size: { weightCentigrams: null }, piece: null });
    expect(input).not.toHaveProperty('weightCentigrams');
    expect(input).not.toHaveProperty('overrides');
  });
});

describe('saved prices and requests', () => {
  const input: PriceInput = { method: 'piece_rate', rounding, gst, typedPricePaise: 5000 };
  const now = workOutPrice(input);
  if (!now.ok) throw new Error('no price');

  it('works out the price with its basis, or says why not', () => {
    expect(now.price.finalPaise).toBe(5000);
    expect(workOutPrice({ method: 'piece_rate', rounding, gst })).toMatchObject({ ok: false });
  });

  it('knows the same price, and a request that no longer matches', () => {
    expect(isSamePrice(now.price, now.price, now.basisKey)).toBe(true);
    expect(isSamePrice(now.price, { ...now.price, handSet: !now.price.handSet }, now.basisKey)).toBe(false);
    expect(isSamePrice(now.price, now.price, 'other')).toBe(false);
    expect(requestDiffers(now, now)).toBe(false);
    expect(requestDiffers(now, { ...now, basisKey: 'other' })).toBe(true);
    expect(requestDiffers(now, { ...now, price: { ...now.price, finalPaise: 1 } })).toBe(true);
  });

  it('refuses prices on archived products and on sizes of a calculator product by piece', () => {
    const product = { state: 'draft', method: 'calculator', tracking: 'piece' } as const;
    expect(priceProblem('size', product)).toBe('wrong_target');
    expect(priceProblem('piece', product)).toBeNull();
    expect(priceProblem('piece', { ...product, state: 'archived' })).toBe('archived');
    expect(priceProblem('size', { ...product, tracking: 'count' })).toBeNull();
  });

  it('gives a piece-rate size price to the pieces waiting for one', () => {
    expect(givesSizePriceToPieces('size', { method: 'piece_rate', tracking: 'piece' })).toBe(true);
    expect(givesSizePriceToPieces('size', { method: 'piece_rate', tracking: 'count' })).toBe(false);
    expect(givesSizePriceToPieces('piece', { method: 'piece_rate', tracking: 'piece' })).toBe(false);
    expect(waitsForSizePrice('waiting_price', false)).toBe(true);
    expect(waitsForSizePrice('waiting_price', true)).toBe(false);
    expect(waitsForSizePrice('withdrawn', false)).toBe(false);
  });
});

describe('moving and changing pieces', () => {
  it('puts a piece back as available only with a price', () => {
    expect(isPutBack('sold', 'available')).toBe(true);
    expect(isPutBack('available', 'sold')).toBe(false);
    expect(movedTo('sold', 'available', false)).toBe('waiting_price');
    expect(movedTo('withdrawn', 'waiting_price', true)).toBe('available');
    expect(movedTo('available', 'sold', true)).toBe('sold');
    expect(movedTo('waiting_price', 'available', false)).toBe('available');
  });

  it('sends an available calculator piece back to waiting when changed', () => {
    expect(stateAfterPieceChange('calculator', 'available')).toBe('waiting_price');
    expect(stateAfterPieceChange('calculator', 'sold')).toBe('sold');
    expect(stateAfterPieceChange('piece_rate', 'available')).toBe('available');
  });
});

describe('ticked sizes', () => {
  const values = [
    { id: 'a', retired: false },
    { id: 'b', retired: true },
  ];

  it('must belong to the list, once each, and not be newly retired', () => {
    expect(invalidTicks(values, ['a'], [])).toBe(false);
    expect(invalidTicks(values, ['a', 'a'], [])).toBe(true);
    expect(invalidTicks(values, ['z'], [])).toBe(true);
    expect(invalidTicks(values, ['b'], [])).toBe(true);
    expect(invalidTicks(values, ['b'], ['b'])).toBe(false);
    expect(invalidTicks(null, [null], [])).toBe(false);
    expect(invalidTicks(null, ['a'], [])).toBe(true);
    expect(invalidTicks(values, [null], [])).toBe(true);
  });

  it('finds the removed size that holds stock or pieces', () => {
    const rows = [
      { id: '1', quantity: 0 },
      { id: '2', quantity: 0 },
    ];
    expect(holdsStock(rows, new Set())).toBeUndefined();
    expect(holdsStock(rows, new Set(['2']))?.id).toBe('2');
    expect(holdsStock([{ id: '3', quantity: 1 }], new Set())?.id).toBe('3');
  });

  it('finds the priced size that would be removed or reweighed', () => {
    const priced = { sizeValueId: 'a', weightCentigrams: 100, priced: true };
    expect(pricedSizeTouched([priced], [{ sizeValueId: 'a', weightCentigrams: 100 }])).toBeUndefined();
    expect(pricedSizeTouched([priced], [{ sizeValueId: 'a', weightCentigrams: 200 }])).toBe(priced);
    expect(pricedSizeTouched([priced], [])).toBe(priced);
    expect(pricedSizeTouched([{ ...priced, priced: false }], [])).toBeUndefined();
  });

  it('takes weights only for a calculator product by count', () => {
    expect(takesSizeWeights('calculator', 'count')).toBe(true);
    expect(takesSizeWeights('calculator', 'piece')).toBe(false);
    expect(takesSizeWeights('piece_rate', 'count')).toBe(false);
  });

  it('knows what is waiting for a price', () => {
    expect(isWaitingForPrice('count', [false, true], [])).toBe(true);
    expect(isWaitingForPrice('count', [true], ['waiting_price'])).toBe(false);
    expect(isWaitingForPrice('piece', [false], ['available'])).toBe(false);
    expect(isWaitingForPrice('piece', [], ['waiting_price'])).toBe(true);
  });
});

describe('saving a size list', () => {
  const existing = [
    { id: '1', label: '12', retired: false },
    { id: '2', label: '14', retired: true },
  ];

  it('deletes an unused value left out and retires a used one', () => {
    expect(planSizeValues(existing, [], new Set(['1']))).toEqual({
      ok: true,
      final: [{ id: '1', label: '12', retired: true }],
      removed: ['2'],
    });
  });

  it('un-retires a value typed again', () => {
    const plan = planSizeValues(existing, [existing[0]!, { label: '14', retired: false }], new Set());
    expect(plan).toEqual({ ok: true, final: [existing[0], { id: '2', label: '14', retired: false }], removed: [] });
  });

  it('refuses unknown values, a value twice and a repeated label', () => {
    expect(planSizeValues(existing, [{ id: '9', label: 'x', retired: false }], new Set())).toEqual({ ok: false, reason: 'not_found' });
    expect(planSizeValues(existing, [existing[0]!, existing[0]!], new Set())).toEqual({ ok: false, reason: 'invalid_details' });
    expect(planSizeValues([], [{ label: 'S', retired: false }, { label: 's', retired: false }], new Set())).toEqual({
      ok: false,
      reason: 'duplicate_label',
    });
  });
});

describe('product details', () => {
  const draft = {
    method: 'piece_rate' as const,
    silverCategoryId: 's',
    purity: '80' as const,
    purityVerified: null,
    finish: 'plain' as const,
    lineOverrides: [{ kind: 'remove' as const, id: 'design' }],
    shownFields: { weight: true, perPair: false, breakdownLineIds: ['design'] },
  };

  it('keeps only what the way of pricing uses', () => {
    expect(settleSilver(draft)).toEqual({
      ok: true,
      details: {
        ...draft,
        silverCategoryId: null,
        purityVerified: false,
        lineOverrides: [],
        shownFields: { weight: true, perPair: false, breakdownLineIds: [] },
      },
    });
    expect(settleSilver({ ...draft, method: 'calculator' as const })).toMatchObject({
      ok: true,
      details: { silverCategoryId: 's', purity: null, purityVerified: null, finish: null },
    });
  });

  it('says what is missing', () => {
    expect(settleSilver({ ...draft, purity: null })).toEqual({ ok: false, reason: 'invalid_purity' });
    expect(settleSilver({ ...draft, finish: null })).toEqual({ ok: false, reason: 'invalid_finish' });
    expect(settleSilver({ ...draft, method: 'calculator' as const, silverCategoryId: null })).toEqual({
      ok: false,
      reason: 'invalid_silver_category',
    });
  });

  it('suggests codes and names copies', () => {
    expect(codeInitials('Toe rings')).toBe('TR');
    expect(codeInitials('—')).toBe('P');
    expect(freeProductCode('TR', ['tr-1', 'TR-2', 'X-3'])).toBe('TR-3');
    expect(copyName('Kada', 80)).toBe('Kada (copy)');
    expect(copyName('abcdefghij', 12)).toBe('abcde (copy)');
    expect(copyName('abcd\u{1F48D}', 12)).toBe('abcd (copy)');
  });

  it('writes the same values the same way', () => {
    expect(canonical({ b: 1, a: { d: 2, c: [3] } })).toBe(canonical({ a: { c: [3], d: 2 }, b: 1 }));
  });
});

describe('guards on saving details', () => {
  it('counts a size with stock or a price as in use', () => {
    expect(isSizeInUse({ quantity: 0, priced: false })).toBe(false);
    expect(isSizeInUse({ quantity: 1, priced: false })).toBe(true);
    expect(isSizeInUse({ quantity: 0, priced: true })).toBe(true);
  });

  it('sees when a new method or silver category would drop or orphan charge changes', () => {
    const current = { method: 'calculator' as const, silverCategoryId: 'a', lineOverrides: [] };
    const changed = [{ kind: 'remove' as const, id: 'design' }];
    expect(losesCharges(current, { ...current, silverCategoryId: 'b' }, [])).toBe(false);
    expect(losesCharges(current, { ...current, silverCategoryId: 'b' }, [changed])).toBe(true);
    expect(losesCharges({ ...current, lineOverrides: changed }, { ...current, silverCategoryId: 'b' }, [])).toBe(true);
    expect(losesCharges({ ...current, lineOverrides: changed }, current, [changed])).toBe(false);
  });
});
