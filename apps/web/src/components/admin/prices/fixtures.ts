/** Rows for the price tests: the shapes the server sends, with made-up money. */
import type { SavedPrice } from '@argiva/domain';
import type { PriceInput, PriceResult } from '@argiva/pricing';
import type { PieceRateRowView, ReviewRowView } from './types';

export const rounding = { stepPaise: 100, mode: 'nearest' } as const;
export const gstOff = { enabled: false, rateBasisPoints: 300 };
export const gstOn = { enabled: true, rateBasisPoints: 300 };

export const priced = (finalPaise: number, chosenPaise = finalPaise): PriceResult => ({
  ok: true,
  lines: [],
  silverValuePaise: null,
  suggestedPaise: null,
  subtotalPaise: null,
  chosenPaise,
  handSet: false,
  gstPaise: finalPaise - chosenPaise,
  roundOffPaise: 0,
  finalPaise,
});

export const unpriced = (detail: string): PriceResult => ({ ok: false, reason: 'missing_weight', detail });

const input: PriceInput = { method: 'piece_rate', typedPricePaise: 120000, rounding, gst: gstOff };

export const saved = (finalPaise: number, over: Partial<SavedPrice> = {}): SavedPrice => ({
  beforeGstPaise: finalPaise,
  finalPaise,
  handSet: false,
  input,
  ...over,
});

let counter = 0;
/** A calculated price now 1200 rupees that would be 1320. */
export function reviewRow(over: Partial<ReviewRowView> = {}): ReviewRowView {
  counter += 1;
  return {
    target: { type: 'size', id: `size-${counter}` },
    expectedVersion: 2,
    productName: 'Kada',
    productCode: `K-${counter}`,
    label: 'Size 12',
    shopCategoryId: 'bangles',
    silverCategoryId: 'silver-925',
    now: saved(120000),
    calculated: priced(132000),
    kept: null,
    handSet: false,
    selected: true,
    waitingRequest: false,
    ...over,
  };
}

export function pieceRateRow(over: Partial<PieceRateRowView> = {}): PieceRateRowView {
  counter += 1;
  return {
    target: { type: 'piece', id: `piece-${counter}` },
    expectedVersion: 3,
    productName: 'Toe ring',
    productCode: `T-${counter}`,
    label: `Piece T-${counter}`,
    shopCategoryId: 'rings',
    now: saved(80000),
    waitingRequest: false,
    ...over,
  };
}
