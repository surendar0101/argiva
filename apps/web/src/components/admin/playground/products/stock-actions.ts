/**
 * Practice sizes, quantities and pieces, by the real rules (see `@argiva/domain`): ticking sizes and
 * changing a piece are details changes; quantities, adding and moving pieces are stock changes.
 */
import {
  can,
  canonical,
  holdsStock,
  invalidTicks,
  isPutBack,
  mayClearPrice,
  mayEditDetails,
  mayMovePiece,
  movedTo,
  newPiece,
  nextPieceCode,
  pricedSizeTouched,
  stateAfterPieceChange,
  takesSizeWeights,
  type PieceState,
  type SavedPrice,
} from '@argiva/domain';
import { MAX_LOW_STOCK_LIMIT } from '../../../../lib/pricing-limits';
import { overridesProblem } from '../../../../lib/product-charges';
import {
  limitSchema,
  parseSizes,
  pieceChargesSchema,
  quantitySchema,
  weightSchema,
  type TickedSizes,
} from '../../../../lib/product-schema';
import {
  invalidLimitMessage,
  NO_PIECE_CHARGES,
  PRICED_PIECE_WEIGHT,
  refusalFor,
  SIZE_PRICE_WAITING,
  SIZE_WEIGHTS_NOT_TAKEN,
  sizeInUseMessage,
  WEIGHT_EACH_PIECE,
} from '../../../../lib/refusal-messages';
import { readNewPieces } from '../../../../lib/weights';
import type { AddPiecesInput, MovePieceInput, UpdatePieceInput } from '../../../../server/admin/pieces';
import type { SaveSizesInput, SetQuantityInput } from '../../../../server/admin/stock';
import { change, dropOfferRequests, dropRequests, newId, openProduct, refused, stop, touch } from './change';
import type { Outcome, PracticePiece, PracticeProduct, PracticeProducts, TryAs } from './types';

const inOrder = (sizes: TickedSizes) =>
  canonical(
    sizes
      .map(({ sizeValueId, weightCentigrams }) => ({ sizeValueId, weightCentigrams }))
      .sort((a, b) => String(a.sizeValueId).localeCompare(String(b.sizeValueId))),
  );

/** Every ticked size. A weight left out is cleared. */
export function saveSizes(
  state: PracticeProducts,
  tryAs: TryAs,
  input: Omit<SaveSizesInput, 'expectedVersion'>,
): Outcome {
  const parsed = parseSizes(input.sizes);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const ticked = parsed.sizes;
  return change(state, tryAs, 'products.edit', (next) => {
    const product = openProduct(next, input.productId);
    if (!mayEditDetails(tryAs, product.state)) stop('forbidden');
    const values = next.sizeLists.find((list) => list.id === product.sizeListId)?.values ?? null;
    const existing = product.sizes;
    const wrong = invalidTicks(
      values,
      ticked.map((size) => size.sizeValueId),
      existing.map((size) => size.sizeValueId),
    );
    if (wrong) stop('invalid_sizes');
    if (!takesSizeWeights(product.method, product.tracking) && ticked.some((size) => size.weightCentigrams !== null)) {
      stop('invalid_item_weight', SIZE_WEIGHTS_NOT_TAKEN);
    }
    if (inOrder(existing) === inOrder(ticked)) stop('nothing_changed');
    const labelOf = (sizeValueId: string | null) => values?.find((value) => value.id === sizeValueId)?.label;

    const removed = existing.filter((size) => !ticked.some((one) => one.sizeValueId === size.sizeValueId));
    const used = holdsStock(removed, new Set(product.pieces.map((piece) => piece.sizeId)));
    if (used) stop('size_in_use', sizeInUseMessage(labelOf(used.sizeValueId)));
    if (!mayClearPrice(tryAs)) {
      const touched = pricedSizeTouched(
        existing.map((size) => ({ ...size, priced: size.price !== null })),
        ticked,
      );
      if (touched) stop('price_protected');
      const asked = existing.some(
        (size) =>
          next.requests.some((request) => request.targetId === size.id) &&
          ticked.some((one) => one.sizeValueId === size.sizeValueId && one.weightCentigrams !== size.weightCentigrams),
      );
      if (asked && product.method === 'calculator') stop('price_protected', SIZE_PRICE_WAITING);
    }
    dropRequests(next, removed.map((size) => size.id));
    dropOfferRequests(next, removed.map((size) => size.id));
    product.sizes = ticked.map((one) => {
      const current = existing.find((size) => size.sizeValueId === one.sizeValueId);
      if (!current) return { ...one, id: newId(), quantity: 0, price: null, priceVersion: 0 };
      if (current.weightCentigrams === one.weightCentigrams) return current;
      // A calculator price was worked out from the old weight.
      const calculator = product.method === 'calculator';
      if (calculator) dropRequests(next, [current.id]);
      const cleared = calculator && current.price !== null ? { price: null, priceVersion: current.priceVersion + 1 } : {};
      return { ...current, weightCentigrams: one.weightCentigrams, ...cleared };
    });
    touch(product);
  });
}

export function setQuantity(
  state: PracticeProducts,
  tryAs: TryAs,
  input: Omit<SetQuantityInput, 'expectedVersion'>,
): Outcome {
  const quantity = quantitySchema.safeParse(input.quantity);
  if (!quantity.success) return refused('invalid_quantity');
  return change(state, tryAs, 'stock.edit', (next) => {
    const owner = next.products.find((one) => one.sizes.some((size) => size.id === input.sizeId)) ?? stop('not_found');
    const product = openProduct(next, owner.id);
    if (product.tracking !== 'count') stop('wrong_tracking');
    const size = product.sizes.find((one) => one.id === input.sizeId)!;
    if (size.quantity === quantity.data) stop('nothing_changed');
    size.quantity = quantity.data;
  });
}

export function addPieces(
  state: PracticeProducts,
  tryAs: TryAs,
  input: Omit<AddPiecesInput, 'expectedVersion'>,
): Outcome {
  const wanted = readNewPieces(input);
  if (!wanted.ok) return refused(wanted.reason, wanted.message);
  return change(state, tryAs, 'stock.edit', (next) => {
    const product = openProduct(next, input.productId);
    if (product.tracking !== 'piece') stop('wrong_tracking');
    if (product.method === 'calculator' && input.count !== undefined) stop('invalid_pieces', WEIGHT_EACH_PIECE);
    const size = product.sizes.find((one) => one.id === input.sizeId) ?? stop('not_found');
    // All products' codes count: a product code can be used again after a rename.
    const taken = new Set(next.products.flatMap((one) => one.pieces.map((piece) => piece.code)));
    const codes: string[] = [];
    for (const weightCentigrams of wanted.weights) {
      const free = nextPieceCode(product.code, product.nextPieceNumber, taken);
      product.nextPieceNumber = free.next;
      codes.push(free.code);
      const start = newPiece(product.method, size.price);
      product.pieces.push({
        id: newId(),
        sizeId: size.id,
        code: free.code,
        weightCentigrams,
        lineOverrides: [],
        state: start.state,
        price: structuredClone(start.price),
        priceVersion: 1,
      });
    }
    touch(product);
    return { codes };
  });
}

/** The piece and its product, which must not be archived. */
function openPiece(state: PracticeProducts, pieceId: string): { product: PracticeProduct; piece: PracticePiece } {
  const owner = state.products.find((one) => one.pieces.some((piece) => piece.id === pieceId)) ?? stop('not_found');
  const product = openProduct(state, owner.id);
  return { product, piece: product.pieces.find((one) => one.id === pieceId)! };
}

const PIECE_STATES: readonly PieceState[] = ['waiting_price', 'available', 'sold', 'withdrawn'];

export function movePiece(
  state: PracticeProducts,
  tryAs: TryAs,
  input: Omit<MovePieceInput, 'expectedVersion'>,
): Outcome {
  if (!PIECE_STATES.includes(input.to)) return refused('invalid_move');
  return change(state, tryAs, 'stock.edit', (next) => {
    const { product, piece } = openPiece(next, input.pieceId);
    // One put back without its own price takes what a new piece of its size would.
    let taken: SavedPrice | null = null;
    if (isPutBack(piece.state, input.to) && !piece.price && !next.requests.some((request) => request.targetId === piece.id)) {
      taken = newPiece(product.method, product.sizes.find((size) => size.id === piece.sizeId)!.price).price;
    }
    const to = movedTo(piece.state, input.to, piece.price !== null || taken !== null);
    // No move an owner cannot make is open to anyone.
    if (!mayMovePiece(tryAs, piece.state, to)) stop(mayMovePiece('owner', piece.state, to) ? 'forbidden' : 'invalid_move');
    piece.state = to;
    if (taken) {
      piece.price = structuredClone(taken);
      piece.priceVersion += 1;
    }
    touch(product);
  });
}

/**
 * Changes a piece's weight or charges. For a calculator piece that unmakes its price and any price
 * waiting for approval, and an available piece waits again.
 */
export function updatePiece(
  state: PracticeProducts,
  tryAs: TryAs,
  input: Omit<UpdatePieceInput, 'expectedVersion'>,
): Outcome {
  const weight = weightSchema.nullable().optional().safeParse(input.weightCentigrams);
  if (!weight.success) return refused('invalid_item_weight');
  const charges = pieceChargesSchema.safeParse({ lineOverrides: input.lineOverrides });
  if (!charges.success) {
    return { ok: false, message: refusalFor(charges.error, { lineOverrides: 'invalid_lines' }).message };
  }
  const overrides = charges.data.lineOverrides;
  return change(state, tryAs, 'products.edit', (next) => {
    const { product, piece } = openPiece(next, input.pieceId);
    if (!mayEditDetails(tryAs, product.state)) stop('forbidden');
    const calculator = product.method === 'calculator';
    const nextWeight = weight.data === undefined ? piece.weightCentigrams : weight.data;
    if (calculator && weight.data === null) stop('invalid_item_weight');
    const nextOverrides = overrides ?? piece.lineOverrides;
    const chargesChanged = canonical(nextOverrides) !== canonical(piece.lineOverrides);
    if (nextWeight === piece.weightCentigrams && !chargesChanged) stop('nothing_changed');
    if (calculator && piece.price && !mayClearPrice(tryAs)) stop('price_protected');
    if (!can(tryAs, 'products.price')) {
      if (chargesChanged) stop('charges_locked');
      if (piece.price) stop('price_protected', PRICED_PIECE_WEIGHT);
    }
    if (chargesChanged && !calculator && nextOverrides.length) stop('invalid_lines', NO_PIECE_CHARGES);
    if (chargesChanged && nextOverrides.length) {
      const silver = next.silver.find((one) => one.id === product.silverCategoryId)!;
      const problem = overridesProblem(silver.lines, [...product.lineOverrides, ...nextOverrides]);
      if (problem) stop('invalid_lines', problem);
    }
    piece.weightCentigrams = nextWeight;
    piece.lineOverrides = nextOverrides;
    piece.state = stateAfterPieceChange(product.method, piece.state);
    if (calculator) {
      dropRequests(next, [piece.id]);
      if (piece.price) {
        piece.price = null;
        piece.priceVersion += 1;
      }
    }
    touch(product);
  });
}

/** The overall low-stock limit, used by products without their own. */
export function setLowStockLimit(state: PracticeProducts, tryAs: TryAs, input: { limit: number }): Outcome {
  if (!can(tryAs, 'lists.manage')) return refused('forbidden');
  const limit = limitSchema.safeParse(input.limit);
  if (!limit.success) return refused('invalid_limit', invalidLimitMessage(MAX_LOW_STOCK_LIMIT));
  return change(state, tryAs, 'lists.manage', (next) => {
    if (next.lowStockLimit === limit.data) stop('nothing_changed');
    next.lowStockLimit = limit.data;
  });
}
