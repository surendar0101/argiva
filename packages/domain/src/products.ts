import { calculatePrice, type PriceInput } from '@argiva/pricing';

/** Product, stock and price rules shared by the admin server and the practice area. */
export type Tracking = 'piece' | 'count';
export type PricingMethod = 'piece_rate' | 'calculator';
export type ProductState = 'draft' | 'published' | 'archived';
export type PieceState = 'waiting_price' | 'available' | 'sold' | 'withdrawn';

export interface SavedPrice {
  beforeGstPaise: number;
  finalPaise: number;
  handSet: boolean;
  input: PriceInput;
}

/** The price to store for these inputs, or why there is none. */
export function savedPriceFrom(
  input: PriceInput,
): { ok: true; price: SavedPrice } | { ok: false; reason: string } {
  const result = calculatePrice(input);
  if (!result.ok) return { ok: false, reason: result.detail };
  const { chosenPaise, finalPaise, handSet } = result;
  return { ok: true, price: { beforeGstPaise: chosenPaise, finalPaise, handSet, input } };
}

// Stored JSON may come back with its keys in another order.
function sortKeys(_key: string, value: unknown): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** The same text for the same values, whatever order their keys are in. */
export const canonical = (value: unknown): string => JSON.stringify(value, sortKeys);

/** Identifies what a price was worked out from, so a change since a request can be seen. */
export function priceBasisKey(input: PriceInput): string {
  const basis: Record<string, unknown> = { ...input };
  delete basis.typedPricePaise;
  if (input.method === 'calculator' && !input.overrides?.length) delete basis.overrides;
  return canonical(basis);
}

/** A piece-rate piece takes its size's approved price; every other piece waits for one. */
export function newPiece(
  method: PricingMethod,
  sizePrice: SavedPrice | null,
): { state: PieceState; price: SavedPrice | null } {
  return method === 'piece_rate' && sizePrice
    ? { state: 'available', price: sizePrice }
    : { state: 'waiting_price', price: null };
}

export function stateAfterPricing(current: PieceState): PieceState {
  return current === 'waiting_price' ? 'available' : current;
}

// Maps (not plain objects) so keys such as "toString" or "__proto__" never
// resolve through the prototype chain. Anything absent is denied.
const ANY_STAFF: ReadonlySet<string> = new Set(['owner', 'manager', 'catalog_editor']);
const SENIOR_STAFF: ReadonlySet<string> = new Set(['owner', 'manager']);

// Pricing, not a move, takes a piece from waiting_price to available.
const PIECE_MOVES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['available>sold', ANY_STAFF],
  ['available>withdrawn', ANY_STAFF],
  ['waiting_price>withdrawn', ANY_STAFF],
  ['sold>available', SENIOR_STAFF],
  ['sold>waiting_price', SENIOR_STAFF],
  ['withdrawn>available', SENIOR_STAFF],
  ['withdrawn>waiting_price', SENIOR_STAFF],
]);

/**
 * Whether this role may move a piece by hand. When putting a piece back, the caller
 * picks `available` or `waiting_price` by whether the piece has a price.
 */
export function mayMovePiece(role: string, from: PieceState, to: PieceState): boolean {
  return PIECE_MOVES.get(`${from}>${to}`)?.has(role) ?? false;
}

/**
 * Whether this role may make a change that clears or removes a saved price: a calculator piece's
 * weight or charges, a calculator size's weight, or removing a priced size. The Owner alone; anyone
 * else is told to ask. A price only waiting for approval is not a saved one.
 */
export function mayClearPrice(role: string): boolean {
  return role === 'owner';
}

// An archived product has no entry: it is restored before it is edited.
const DETAIL_EDITORS: ReadonlyMap<ProductState, ReadonlySet<string>> = new Map<
  ProductState,
  ReadonlySet<string>
>([
  ['draft', ANY_STAFF],
  ['published', SENIOR_STAFF],
]);

export function mayEditDetails(role: string, state: ProductState): boolean {
  return DETAIL_EDITORS.get(state)?.has(role) ?? false;
}

/**
 * The way of tracking and of pricing can change only on a draft with no pieces, whose sizes hold no
 * stock and no price (`sizesInUse`).
 */
export function structureLocked(state: ProductState, pieceCount: number, sizesInUse: boolean): boolean {
  return state !== 'draft' || pieceCount > 0 || sizesInUse;
}

/** The most a single amount of money may be, in paise: the database columns are 32-bit whole numbers. */
export const MAX_AMOUNT_PAISE = 2_147_483_647;
const MAX_WEIGHTS = 100;
/** The heaviest a size or piece may be: 100000 g in hundredths of a gram. */
export const MAX_WEIGHT_CENTIGRAMS = 10_000_000;
// A comma separates only when space follows, so "24,6" is never read as two weights.
const WEIGHT_SEPARATOR = /[\r\n;]|,(?=\s)/;
const WEIGHT = /^(\d+)(?:\.(\d{1,2}))?$/;

function toCentigrams(entry: string): number | null {
  const match = WEIGHT.exec(entry);
  if (!match) return null;
  // Built from the digits, so no decimal fraction is ever multiplied.
  const centigrams = Number(`${match[1]}${(match[2] ?? '').padEnd(2, '0')}`);
  // However many digits, a number over the limit compares as over it.
  return centigrams > 0 ? centigrams : null;
}

/**
 * Reads a typed list of weights in grams. On failure, `entry` is the first one refused; `tooMany`
 * says it was refused for being past the number allowed, `tooHeavy` for being over the heaviest
 * allowed, and otherwise it is not a weight.
 */
export function parseWeights(
  text: string,
): { ok: true; centigrams: number[] } | { ok: false; entry: string; tooMany?: true; tooHeavy?: true } {
  const centigrams: number[] = [];
  for (const part of text.split(WEIGHT_SEPARATOR)) {
    const entry = part.trim();
    if (!entry) continue;
    const weight = toCentigrams(entry);
    if (centigrams.length === MAX_WEIGHTS) return { ok: false, entry, tooMany: true };
    if (weight === null) return { ok: false, entry };
    if (weight > MAX_WEIGHT_CENTIGRAMS) return { ok: false, entry, tooHeavy: true };
    centigrams.push(weight);
  }
  return { ok: true, centigrams };
}

/** The first free code at or after `from`, and the number to continue from. */
export function nextPieceCode(
  productCode: string,
  from: number,
  taken: ReadonlySet<string>,
): { code: string; next: number } {
  let number = from;
  while (taken.has(`${productCode}-${number}`)) number += 1;
  return { code: `${productCode}-${number}`, next: number + 1 };
}

export function isLowStock(available: number, limit: number): boolean {
  return available <= limit;
}

/**
 * Whether a product shows as low on stock. Only one that has stock to run low can: by count, any of
 * its sizes; by piece, its available pieces once it has had a piece. An archived product never does.
 */
export function hasLowStock(product: {
  state: ProductState;
  tracking: Tracking;
  limit: number;
  /** The quantity of each size. */
  quantities: readonly number[];
  /** The state of every piece it has had. */
  pieceStates: readonly PieceState[];
}): boolean {
  const { state, tracking, limit, quantities, pieceStates } = product;
  if (state === 'archived') return false;
  if (tracking === 'count') return quantities.some((quantity) => isLowStock(quantity, limit));
  return pieceStates.length > 0 && isLowStock(pieceStates.filter((piece) => piece === 'available').length, limit);
}
