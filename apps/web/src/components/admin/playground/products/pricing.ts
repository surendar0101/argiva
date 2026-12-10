/** What a practice size or piece price is worked out from, and how a waiting request stands. */
import { priceInputFrom, priceProblem, requestDiffers, workOutPrice, type SavedPrice } from '@argiva/domain';
import type { PriceInput } from '@argiva/pricing';
import { missingCharge } from '../../../../lib/product-charges';
import { sizeName } from '../../../../lib/product-labels';
import type { PracticePiece, PracticeProduct, PracticeProducts, PracticeRequest, PracticeSize } from './types';

export interface Target {
  type: 'size' | 'piece';
  product: PracticeProduct;
  /** The size itself, or the piece's size. */
  size: PracticeSize;
  piece: PracticePiece | null;
  /** The size or piece whose price this is. */
  own: PracticeSize | PracticePiece;
}

export function findTarget(state: PracticeProducts, target: { type: 'size' | 'piece'; id: string }): Target | null {
  for (const product of state.products) {
    const piece = target.type === 'piece' ? (product.pieces.find((one) => one.id === target.id) ?? null) : null;
    if (target.type === 'piece' && !piece) continue;
    const size = product.sizes.find((one) => one.id === (piece ? piece.sizeId : target.id));
    if (size) return { type: target.type, product, size, piece, own: piece ?? size };
  }
  return null;
}

export function inputFor(state: PracticeProducts, { product, size, piece }: Target, typedPricePaise?: number): PriceInput {
  const silver =
    product.method === 'calculator' ? state.silver.find((one) => one.id === product.silverCategoryId)! : null;
  return priceInputFrom(
    { rounding: { ...state.rounding }, gst: { ...state.gst }, silver: structuredClone(silver) },
    { lineOverrides: structuredClone(product.lineOverrides), size, piece: structuredClone(piece) },
    typedPricePaise,
  );
}

/** The way out when a charge change names a charge that is gone, as the real service says it. */
export function missingFor(state: PracticeProducts, { product, piece }: Target): string | null {
  if (product.method !== 'calculator') return null;
  const silver = state.silver.find((one) => one.id === product.silverCategoryId)!;
  return missingCharge(silver.lines, product.lineOverrides, piece);
}

/** Approving would be refused when `stale`; `price` is then null if none can be worked out. */
export function requestState(
  state: PracticeProducts,
  request: PracticeRequest,
): { target: Target; stale: boolean; price: SavedPrice | null } | null {
  const target = findTarget(state, { type: request.type, id: request.targetId });
  if (!target) return null;
  if (priceProblem(target.type, target.product) || target.own.priceVersion !== request.baseVersion) {
    return { target, stale: true, price: null };
  }
  const now = workOutPrice(inputFor(state, target, request.price.input.typedPricePaise));
  if (!now.ok) return { target, stale: true, price: null };
  return { target, stale: requestDiffers(request, now), price: now.price };
}

/** "Size 12", "One size", or the piece's code: how a price is named in lists. */
export function targetLabel(state: PracticeProducts, { product, size, piece }: Pick<Target, 'product' | 'size' | 'piece'>): string {
  if (piece) return `Piece ${piece.code}`;
  const values = state.sizeLists.find((list) => list.id === product.sizeListId)?.values ?? [];
  return sizeName(values.find((value) => value.id === size.sizeValueId)?.label ?? null);
}
