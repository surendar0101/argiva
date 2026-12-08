/**
 * What each change to a product, its sizes, pieces and prices does, as plain functions. The admin
 * server and the practice area both use these, so the two cannot drift apart.
 */
import type { ChargeOverride, ChargeLine, GstSetting, PriceInput, RoundingRule } from '@argiva/pricing';
import {
  priceBasisKey,
  savedPriceFrom,
  type PieceState,
  type PricingMethod,
  type ProductState,
  type SavedPrice,
  type Tracking,
} from './products';

/** What every price of one product shares. `silver` is null for a piece-rate product. */
export interface PriceContext {
  rounding: RoundingRule;
  gst: GstSetting;
  silver: { ratePaisePerGram: number; lines: ChargeLine[] } | null;
}

/**
 * The inputs for a size or piece as things are now: the product's charge changes then the piece's,
 * and the piece's own weight, or else the size's. A missing weight is left out, so the pricing
 * module says so rather than guessing.
 */
export function priceInputFrom(
  { rounding, gst, silver }: PriceContext,
  parts: {
    /** The product's charge changes. */
    lineOverrides: ChargeOverride[];
    size: { weightCentigrams: number | null };
    piece: { weightCentigrams: number | null; lineOverrides: ChargeOverride[] } | null;
  },
  typedPricePaise?: number,
): PriceInput {
  const typed = typedPricePaise === undefined ? {} : { typedPricePaise };
  if (!silver) return { method: 'piece_rate', rounding, gst, ...typed };
  const weight = parts.piece ? parts.piece.weightCentigrams : parts.size.weightCentigrams;
  const overrides = [...parts.lineOverrides, ...(parts.piece?.lineOverrides ?? [])];
  return {
    method: 'calculator',
    ...(weight === null ? {} : { weightCentigrams: weight }),
    ratePaisePerGram: silver.ratePaisePerGram,
    lines: silver.lines,
    ...(overrides.length ? { overrides } : {}),
    ...typed,
    rounding,
    gst,
  };
}

export interface WorkedPrice {
  price: SavedPrice;
  /** Says what the price was worked out from; see `priceBasisKey`. */
  basisKey: string;
}

export function workOutPrice(input: PriceInput): ({ ok: true } & WorkedPrice) | { ok: false; reason: string } {
  const priced = savedPriceFrom(input);
  return priced.ok ? { ok: true, price: priced.price, basisKey: priceBasisKey(input) } : priced;
}

const sameAmounts = (a: SavedPrice, b: SavedPrice) =>
  a.beforeGstPaise === b.beforeGstPaise && a.finalPaise === b.finalPaise && a.handSet === b.handSet;

/** Two prices are the same when they come to the same amounts from the same inputs. */
export const isSamePrice = (saved: SavedPrice, next: SavedPrice, basisKey: string): boolean =>
  sameAmounts(saved, next) && saved.input.typedPricePaise === next.input.typedPricePaise && priceBasisKey(saved.input) === basisKey;

/**
 * Whether a waiting request no longer matches the price worked out now. The amounts the Owner is
 * shown must be the amounts that would be saved, from what the request was worked out from.
 */
export const requestDiffers = (requested: WorkedPrice, now: WorkedPrice): boolean =>
  !sameAmounts(requested.price, now.price) || requested.basisKey !== now.basisKey;

/**
 * Why no price can be set on a size or piece, if so: an archived product is restored first, and a
 * calculator product tracked by piece has a weight, and so a price, per piece.
 */
export function priceProblem(
  type: 'size' | 'piece',
  product: { state: ProductState; method: PricingMethod; tracking: Tracking },
): 'archived' | 'wrong_target' | null {
  if (product.state === 'archived') return 'archived';
  if (type === 'size' && product.method === 'calculator' && product.tracking === 'piece') return 'wrong_target';
  return null;
}

/** Whether a price saved here also goes to the pieces of that size waiting for one. */
export const givesSizePriceToPieces = (
  type: 'size' | 'piece',
  product: { method: PricingMethod; tracking: Tracking },
): boolean => type === 'size' && product.method === 'piece_rate' && product.tracking === 'piece';

/** Which pieces a size price goes to: those with no price of their own, still waiting. */
export const waitsForSizePrice = (state: PieceState, priced: boolean): boolean => state === 'waiting_price' && !priced;

/** Whether a move undoes sold or withdrawn. */
export const isPutBack = (from: PieceState, to: PieceState): boolean =>
  (from === 'sold' || from === 'withdrawn') && (to === 'available' || to === 'waiting_price');

/**
 * The state a move really leads to: a piece put back is available only if it has a price (its own,
 * or its size's), whichever of the two was asked for.
 */
export function movedTo(from: PieceState, to: PieceState, priced: boolean): PieceState {
  if (!isPutBack(from, to)) return to;
  return priced ? 'available' : 'waiting_price';
}

/** A new weight or new charges unmake a calculator piece's price, so one on sale waits again. */
export const stateAfterPieceChange = (method: PricingMethod, state: PieceState): PieceState =>
  method === 'calculator' && state === 'available' ? 'waiting_price' : state;

/** Only a calculator product counted by size takes a weight per size. */
export const takesSizeWeights = (method: PricingMethod, tracking: Tracking): boolean =>
  method === 'calculator' && tracking === 'count';

/**
 * Whether the ticked sizes are wrong: each once, each of the product's size list (or the one size,
 * null, of a product without a list: `listValues` null), and none newly ticked that is retired.
 */
export function invalidTicks(
  listValues: readonly { id: string; retired: boolean }[] | null,
  ticked: readonly (string | null)[],
  alreadyTicked: readonly (string | null)[],
): boolean {
  if (new Set(ticked).size !== ticked.length) return true;
  if (!listValues) return ticked.some((id) => id !== null);
  return ticked.some((id) => {
    const value = listValues.find((item) => item.id === id);
    return !value || (value.retired && !alreadyTicked.includes(id));
  });
}

/** The first of these sizes holding stock or any piece, which therefore cannot be unticked. */
export const holdsStock = <T extends { id: string; quantity: number }>(
  removed: readonly T[],
  sizesWithPieces: ReadonlySet<string>,
): T | undefined => removed.find((size) => size.quantity > 0 || sizesWithPieces.has(size.id));

/** The first priced size that would be removed or reweighed. */
export function pricedSizeTouched<T extends { sizeValueId: string | null; weightCentigrams: number | null; priced: boolean }>(
  existing: readonly T[],
  ticked: readonly { sizeValueId: string | null; weightCentigrams: number | null }[],
): T | undefined {
  return existing.find(
    (size) =>
      size.priced &&
      !ticked.some((next) => next.sizeValueId === size.sizeValueId && next.weightCentigrams === size.weightCentigrams),
  );
}

/** A size (by count) or a piece (by piece) has no price yet. */
export const isWaitingForPrice = (
  tracking: Tracking,
  sizesPriced: readonly boolean[],
  pieceStates: readonly PieceState[],
): boolean => (tracking === 'piece' ? pieceStates.includes('waiting_price') : sizesPriced.includes(false));

export interface SizeValueEntry {
  id?: string | undefined;
  label: string;
  retired: boolean;
}

const fold = (text: string) => text.toLowerCase();

/**
 * The values a size list should hold after a save, and those to delete. A value left out is deleted,
 * or retired if a product uses it (`usedIds`). A new entry with the label of a value that is retired,
 * or left out, takes that value over, which un-retires it.
 */
export function planSizeValues(
  existing: readonly { id: string; label: string; retired: boolean }[],
  given: readonly SizeValueEntry[],
  usedIds: ReadonlySet<string>,
):
  | { ok: true; final: SizeValueEntry[]; removed: string[] }
  | { ok: false; reason: 'not_found' | 'invalid_details' | 'duplicate_label' } {
  const known = new Set(existing.map((value) => value.id));
  const ids = given.flatMap((entry) => (entry.id === undefined ? [] : [entry.id]));
  if (ids.some((id) => !known.has(id))) return { ok: false, reason: 'not_found' };
  if (new Set(ids).size !== ids.length) return { ok: false, reason: 'invalid_details' };

  let entries = [...given];
  for (const entry of given) {
    if (entry.id !== undefined) continue;
    const old = existing.find((value) => {
      if (fold(value.label) !== fold(entry.label)) return false;
      const sent = entries.find((other) => other.id === value.id);
      return !sent || (value.retired && sent.retired && fold(sent.label) === fold(value.label));
    });
    if (!old) continue;
    entries = entries.filter((other) => other.id !== old.id).map((other) => (other === entry ? { ...entry, id: old.id } : other));
  }

  const kept = new Set(entries.map((entry) => entry.id));
  const leftOut = existing.filter((value) => !kept.has(value.id));
  const final = [...entries, ...leftOut.filter((value) => usedIds.has(value.id)).map((value) => ({ ...value, retired: true }))];
  if (new Set(final.map((entry) => fold(entry.label))).size !== final.length) return { ok: false, reason: 'duplicate_label' };
  return { ok: true, final, removed: leftOut.filter((value) => !usedIds.has(value.id)).map((value) => value.id) };
}

/**
 * Keeps only what the way of pricing uses. A calculator product takes purity and finish from its
 * silver category and stores none of its own; a piece-rate product stores them and has no silver
 * category, charge changes or charges to show.
 */
export function settleSilver<
  P,
  F,
  T extends {
    method: PricingMethod;
    silverCategoryId: string | null;
    purity?: P | null | undefined;
    purityVerified?: boolean | null | undefined;
    finish?: F | null | undefined;
    lineOverrides: ChargeOverride[];
    shownFields: { breakdownLineIds: string[] };
  },
>(data: T & { purity?: P | null | undefined; finish?: F | null | undefined }) {
  if (data.method === 'calculator') {
    if (!data.silverCategoryId) return { ok: false as const, reason: 'invalid_silver_category' as const };
    return { ok: true as const, details: { ...data, purity: null, purityVerified: null, finish: null } };
  }
  const { purity, finish } = data;
  if (!purity) return { ok: false as const, reason: 'invalid_purity' as const };
  if (!finish) return { ok: false as const, reason: 'invalid_finish' as const };
  return {
    ok: true as const,
    details: {
      ...data,
      purity,
      finish,
      purityVerified: data.purityVerified ?? false,
      silverCategoryId: null,
      lineOverrides: [] as ChargeOverride[],
      shownFields: { ...data.shownFields, breakdownLineIds: [] as string[] },
    },
  };
}

const MAX_INITIALS = 10;

/** The initials of a shop category's name, which product codes start with. */
export function codeInitials(categoryName: string): string {
  const words = categoryName.normalize('NFD').replace(/\p{M}/gu, '').match(/[A-Za-z0-9]+/g) ?? [];
  return (
    words
      .map((word) => word[0])
      .join('')
      .toUpperCase()
      .slice(0, MAX_INITIALS) || 'P'
  );
}

/** The first number not yet used with these initials, such as `CP-3`. */
export function freeProductCode(initials: string, codes: Iterable<string>): string {
  const taken = new Set(Array.from(codes, (code) => code.toUpperCase()));
  let number = 1;
  while (taken.has(`${initials}-${number}`)) number += 1;
  return `${initials}-${number}`;
}

const COPY_SUFFIX = ' (copy)';

/** Cut so the copy's name still fits, without leaving half a character. */
export const copyName = (name: string, maxLength: number): string =>
  `${name
    .slice(0, maxLength - COPY_SUFFIX.length)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trimEnd()}${COPY_SUFFIX}`;

/** A size with stock or a saved price. */
export const isSizeInUse = (size: { quantity: number; priced: boolean }): boolean => size.quantity > 0 || size.priced;

/**
 * Whether saving this way of pricing or silver category would drop or orphan charge changes the
 * product or one of its pieces has. Only those who may set prices may do that.
 */
export function losesCharges(
  current: { method: PricingMethod; silverCategoryId: string | null; lineOverrides: readonly ChargeOverride[] },
  next: { method: PricingMethod; silverCategoryId: string | null },
  pieceOverrides: readonly (readonly ChargeOverride[])[],
): boolean {
  if (next.method === current.method && next.silverCategoryId === current.silverCategoryId) return false;
  return current.lineOverrides.length > 0 || pieceOverrides.some((changes) => changes.length > 0);
}
