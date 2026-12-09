import { calculatePrice, type CalculatorInput, type PieceRateInput } from '@argiva/pricing';
import { describe, expect, it } from 'vitest';
import {
  hasLowStock,
  isLowStock,
  mayClearPrice,
  mayEditDetails,
  mayMovePiece,
  newPiece,
  nextPieceCode,
  parseWeights,
  priceBasisKey,
  savedPriceFrom,
  stateAfterPricing,
  structureLocked,
  type PieceState,
  type ProductState,
  type SavedPrice,
} from './products';

const rounding = { stepPaise: 100, mode: 'nearest' } as const;
const gst = { enabled: true, rateBasisPoints: 300 };

const calc: CalculatorInput = {
  method: 'calculator',
  weightCentigrams: 2410,
  ratePaisePerGram: 10000,
  lines: [{ id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true }],
  rounding,
  gst,
};

const pieceRate: PieceRateInput = { method: 'piece_rate', typedPricePaise: 80000, rounding, gst };

const price800: SavedPrice = { beforeGstPaise: 80000, finalPaise: 82400, handSet: false, input: pieceRate };

const ROLES = ['owner', 'manager', 'catalog_editor'];
const UNKNOWN_ROLES = ['', 'Owner', 'owner ', 'support', 'toString', 'constructor', '__proto__'];
const PIECE_STATES: PieceState[] = ['waiting_price', 'available', 'sold', 'withdrawn'];
const PRODUCT_STATES: ProductState[] = ['draft', 'published', 'archived'];

describe('savedPriceFrom', () => {
  it('saves the price before GST, the final amount and the inputs used', () => {
    expect(savedPriceFrom(pieceRate)).toEqual({ ok: true, price: price800 });
  });

  it('takes the calculator suggestion when nothing was typed', () => {
    expect(savedPriceFrom(calc)).toEqual({
      ok: true,
      price: { beforeGstPaise: 271000, finalPaise: 279100, handSet: false, input: calc },
    });
  });

  it('marks a price typed over the suggestion as hand-set', () => {
    const typed = { ...calc, typedPricePaise: 280000 };
    expect(savedPriceFrom(typed)).toEqual({
      ok: true,
      price: { beforeGstPaise: 280000, finalPaise: 288400, handSet: true, input: typed },
    });
  });

  it('gives the pricing detail as the reason when no price can be worked out', () => {
    const input = { ...calc, ratePaisePerGram: undefined };
    const result = calculatePrice(input);
    if (result.ok) throw new Error('expected a failure');
    expect(savedPriceFrom(input)).toEqual({ ok: false, reason: result.detail });
  });
});

describe('priceBasisKey', () => {
  it('ignores the typed price', () => {
    expect(priceBasisKey({ ...calc, typedPricePaise: 1 })).toBe(priceBasisKey({ ...calc, typedPricePaise: 2 }));
    expect(priceBasisKey({ ...calc, typedPricePaise: 1 })).toBe(priceBasisKey(calc));
  });

  it.each<[string, Partial<CalculatorInput>]>([
    ['rate', { ratePaisePerGram: 1 }],
    ['weight', { weightCentigrams: 1 }],
    ['charge lines', { lines: [] }],
    ['charge changes', { overrides: [{ kind: 'remove', id: 'design' }] }],
    ['rounding', { rounding: { stepPaise: 1000, mode: 'nearest' } }],
    ['GST', { gst: { enabled: false, rateBasisPoints: 300 } }],
  ])('changes when the %s changes', (_name, change) => {
    expect(priceBasisKey({ ...calc, ...change })).not.toBe(priceBasisKey(calc));
  });

  it('differs between the two pricing methods', () => {
    expect(priceBasisKey(pieceRate)).not.toBe(priceBasisKey(calc));
  });

  it('does not depend on property order, as stored data may reorder it', () => {
    const reordered: CalculatorInput = {
      gst: { rateBasisPoints: 300, enabled: true },
      rounding: { mode: 'nearest', stepPaise: 100 },
      lines: [{ customerVisible: true, value: 30000, basis: 'fixed', name: 'Design charge', id: 'design' }],
      ratePaisePerGram: 10000,
      weightCentigrams: 2410,
      method: 'calculator',
    };
    expect(priceBasisKey(reordered)).toBe(priceBasisKey(calc));
  });

  it('treats no charge changes and an empty list of changes as the same', () => {
    expect(priceBasisKey({ ...calc, overrides: [] })).toBe(priceBasisKey(calc));
  });
});

describe('new and priced pieces', () => {
  it('puts a piece-rate piece with an approved size price on sale at once', () => {
    expect(newPiece('piece_rate', price800)).toEqual({ state: 'available', price: price800 });
  });

  it('leaves a piece-rate piece waiting when its size has no price', () => {
    expect(newPiece('piece_rate', null)).toEqual({ state: 'waiting_price', price: null });
  });

  it('always leaves a calculator piece waiting', () => {
    expect(newPiece('calculator', price800)).toEqual({ state: 'waiting_price', price: null });
    expect(newPiece('calculator', null)).toEqual({ state: 'waiting_price', price: null });
  });

  it('makes only a waiting piece available once priced', () => {
    expect(stateAfterPricing('waiting_price')).toBe('available');
    expect(stateAfterPricing('available')).toBe('available');
    expect(stateAfterPricing('sold')).toBe('sold');
    expect(stateAfterPricing('withdrawn')).toBe('withdrawn');
  });
});

describe('mayMovePiece', () => {
  const everyone = ROLES;
  const seniors = ['owner', 'manager'];
  const MOVES = new Map<string, string[]>([
    ['available>sold', everyone],
    ['available>withdrawn', everyone],
    ['waiting_price>withdrawn', everyone],
    ['sold>available', seniors],
    ['sold>waiting_price', seniors],
    ['withdrawn>available', seniors],
    ['withdrawn>waiting_price', seniors],
  ]);

  for (const from of PIECE_STATES) {
    for (const to of PIECE_STATES) {
      const allowed = MOVES.get(`${from}>${to}`) ?? [];
      it(`${from} to ${to}: ${allowed.join(', ') || 'nobody'}`, () => {
        for (const role of ROLES) expect(mayMovePiece(role, from, to), role).toBe(allowed.includes(role));
        for (const role of UNKNOWN_ROLES) expect(mayMovePiece(role, from, to), role).toBe(false);
      });
    }
  }

  it('refuses unknown states', () => {
    expect(mayMovePiece('owner', 'toString' as PieceState, 'sold')).toBe(false);
    expect(mayMovePiece('owner', 'available', '__proto__' as PieceState)).toBe(false);
  });
});

describe('mayEditDetails', () => {
  const EDITORS: Record<ProductState, string[]> = {
    draft: ROLES,
    published: ['owner', 'manager'],
    archived: [],
  };

  for (const state of PRODUCT_STATES) {
    it(`${state}: ${EDITORS[state].join(', ') || 'nobody'}`, () => {
      for (const role of ROLES) expect(mayEditDetails(role, state), role).toBe(EDITORS[state].includes(role));
      for (const role of UNKNOWN_ROLES) expect(mayEditDetails(role, state), role).toBe(false);
    });
  }

  it('refuses an unknown product state', () => {
    expect(mayEditDetails('owner', 'toString' as ProductState)).toBe(false);
  });
});

describe('structureLocked', () => {
  it('is open only for a draft with no pieces, stock or prices', () => {
    expect(structureLocked('draft', 0, false)).toBe(false);
    expect(structureLocked('draft', 1, false)).toBe(true);
    expect(structureLocked('draft', 0, true)).toBe(true);
    expect(structureLocked('published', 0, false)).toBe(true);
    expect(structureLocked('archived', 0, false)).toBe(true);
  });
});

describe('parseWeights', () => {
  it('reads weights separated by new lines, semicolons or a comma and a space', () => {
    expect(parseWeights('24.1\n24.6, 25')).toEqual({ ok: true, centigrams: [2410, 2460, 2500] });
    expect(parseWeights('1;2.05; 0.01\r\n3,\n4')).toEqual({ ok: true, centigrams: [100, 205, 1, 300, 400] });
  });

  it('ignores blank entries', () => {
    expect(parseWeights('\n 24.1 ;;\n\n, \n25\n')).toEqual({ ok: true, centigrams: [2410, 2500] });
    expect(parseWeights('  ')).toEqual({ ok: true, centigrams: [] });
  });

  it.each(['100000.01', '90071992547409.92', '9'.repeat(400)])('says %j is too heavy', (heavy) => {
    expect(parseWeights(`1\n${heavy}\n2`)).toEqual({ ok: false, entry: heavy, tooHeavy: true });
  });

  it('takes a weight of exactly 100000 g', () => {
    expect(parseWeights('100000')).toEqual({ ok: true, centigrams: [10_000_000] });
  });

  it.each(['0', '-1', '24.123', 'abc', '0.00', '24.', '.5', '1e3', '24 25'])(
    'refuses %j',
    (bad) => {
      expect(parseWeights(bad)).toEqual({ ok: false, entry: bad });
    },
  );

  it('never reads a comma between digits as two weights', () => {
    expect(parseWeights('24.1, 24,6')).toEqual({ ok: false, entry: '24,6' });
  });

  it('allows 100 entries and names the first one over', () => {
    const hundred = Array.from({ length: 100 }, () => '1').join('\n');
    expect(parseWeights(hundred)).toMatchObject({ ok: true });
    expect(parseWeights(`${hundred}\n2`)).toEqual({ ok: false, entry: '2', tooMany: true });
  });
});

describe('nextPieceCode', () => {
  it('numbers from the given number and says where to continue', () => {
    expect(nextPieceCode('KDA', 3, new Set())).toEqual({ code: 'KDA-3', next: 4 });
  });

  it('skips codes already taken', () => {
    expect(nextPieceCode('KDA', 1, new Set(['KDA-1']))).toEqual({ code: 'KDA-2', next: 3 });
    expect(nextPieceCode('KDA', 1, new Set(['KDA-1', 'KDA-2']))).toEqual({ code: 'KDA-3', next: 4 });
  });
});

describe('isLowStock', () => {
  it('is low at or below the limit', () => {
    expect(isLowStock(0, 1)).toBe(true);
    expect(isLowStock(1, 1)).toBe(true);
    expect(isLowStock(2, 1)).toBe(false);
  });
});

describe('hasLowStock', () => {
  const byCount = { state: 'draft', tracking: 'count', limit: 1, quantities: [], pieceStates: [] } as const;
  const byPiece = { ...byCount, tracking: 'piece' } as const;

  it('by count, is low when any of its sizes is', () => {
    expect(hasLowStock(byCount)).toBe(false);
    expect(hasLowStock({ ...byCount, quantities: [5, 1] })).toBe(true);
    expect(hasLowStock({ ...byCount, quantities: [5, 2] })).toBe(false);
  });

  it('by piece, counts available pieces once there has been a piece', () => {
    expect(hasLowStock(byPiece)).toBe(false);
    expect(hasLowStock({ ...byPiece, quantities: [0] })).toBe(false);
    expect(hasLowStock({ ...byPiece, pieceStates: ['sold'] })).toBe(true);
    expect(hasLowStock({ ...byPiece, pieceStates: ['available', 'available'] })).toBe(false);
  });

  it('never applies to an archived product', () => {
    expect(hasLowStock({ ...byCount, state: 'archived', quantities: [0] })).toBe(false);
    expect(hasLowStock({ ...byPiece, state: 'archived', pieceStates: ['sold'] })).toBe(false);
  });
});

describe('clearing or removing a saved price', () => {
  it('is for the Owner alone', () => {
    expect(ROLES.filter(mayClearPrice)).toEqual(['owner']);
    expect(UNKNOWN_ROLES.filter(mayClearPrice)).toEqual([]);
  });
});
