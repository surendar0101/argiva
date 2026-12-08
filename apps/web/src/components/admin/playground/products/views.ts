/**
 * Practice data in the shapes the real screens take, so the practice screens can show it with the
 * same parts. The lists, filters and warnings are worked out as the real ones are.
 */
import { givesSizePriceToPieces, hasLowStock, isLowStock, isWaitingForPrice, waitsForSizePrice } from '@argiva/domain';
import { sizeName } from '../../../../lib/product-labels';
import type { PendingRequest } from '../../../../server/admin/change-requests';
import type { ProductFilter, ProductSummary, ProductView } from '../../../../server/admin/product-reads';
import type { ProductChoices } from '../../products/choices';
import { requestState } from './pricing';
import type { PracticeProduct, PracticeProducts } from './types';

/** Stands for the person who asked, in practice. */
const REQUESTER = { id: 'practice-manager', name: 'Practice Manager' };

const byName = <T extends { name: string }>(list: readonly T[]) =>
  [...list].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

export function practiceChoices(state: PracticeProducts): ProductChoices {
  return {
    categories: structuredClone(state.categories),
    silver: byName(state.silver).map((one) => ({ ...structuredClone(one), version: state.revision, updatedAt: new Date(0) })),
    sizeLists: byName(state.sizeLists).map((one) => ({ ...structuredClone(one), version: state.revision })),
    occasions: byName(state.occasions),
    styles: byName(state.styles),
  };
}

/** The product's sizes in size list order, each with its label. */
function sizesOf(state: PracticeProducts, product: PracticeProduct) {
  const values = state.sizeLists.find((list) => list.id === product.sizeListId)?.values ?? [];
  const position = (id: string | null) => values.findIndex((value) => value.id === id);
  return [...product.sizes]
    .sort((a, b) => position(a.sizeValueId) - position(b.sizeValueId))
    .map((size) => ({ ...size, label: values.find((value) => value.id === size.sizeValueId)?.label ?? null }));
}

export function practiceView(state: PracticeProducts, productId: string): ProductView | null {
  const product = state.products.find((one) => one.id === productId);
  if (!product) return null;
  const copy = structuredClone(product);
  const { sizes, pieces, createdAt, updatedAt, ...details } = copy;
  delete (details as Partial<PracticeProduct>).nextPieceNumber;
  const silver = state.silver.find((one) => one.id === product.silverCategoryId);
  const version = state.revision;
  return {
    ...details,
    version,
    createdAt: new Date(createdAt),
    updatedAt: new Date(updatedAt),
    composition: silver
      ? { purity: silver.purity, purityVerified: silver.purityVerified, finish: silver.finish }
      : { purity: product.purity!, purityVerified: product.purityVerified ?? false, finish: product.finish! },
    sizes: sizesOf(state, { ...product, sizes }).map((size) => ({ ...size, version })),
    // Shorter codes first, so CODE-10 follows CODE-9.
    pieces: pieces
      .sort((a, b) => a.code.length - b.code.length || a.code.localeCompare(b.code))
      .map((piece) => ({ ...piece, version })),
    pendingPriceRequests: state.requests
      .filter((request) => request.productId === productId)
      .map((request) => ({
        id: request.id,
        targetType: request.type === 'size' ? 'size_price' : 'piece_price',
        targetId: request.targetId,
        price: request.price,
        requestedBy: REQUESTER,
        createdAt: new Date(request.createdAt),
      })),
  };
}

/** Products by name. Archived ones appear only under the `archived` filter. */
export function practiceSummaries(
  state: PracticeProducts,
  { search, filter }: { search?: string | undefined; filter?: ProductFilter | undefined } = {},
): ProductSummary[] {
  const wanted = search?.trim().toLowerCase() ?? '';
  return byName(state.products)
    .filter((product) => (filter === 'archived') === (product.state === 'archived'))
    .filter((product) => filter !== 'draft' || product.state === 'draft')
    .filter((product) => `${product.name}\n${product.code}`.toLowerCase().includes(wanted))
    .map((product): ProductSummary => {
      const limit = product.lowStockLimit ?? state.lowStockLimit;
      const sizes = sizesOf(state, product);
      const pieceStates = product.pieces.map((piece) => piece.state);
      const lowStock = hasLowStock({
        state: product.state,
        tracking: product.tracking,
        limit,
        quantities: sizes.map((size) => size.quantity),
        pieceStates,
      });
      return {
        id: product.id,
        code: product.code,
        name: product.name,
        categoryId: product.categoryId,
        categoryName: state.categories.find((one) => one.id === product.categoryId)!.name,
        state: product.state,
        tracking: product.tracking,
        method: product.method,
        version: state.revision,
        updatedAt: new Date(product.updatedAt),
        waitingPrice: isWaitingForPrice(
          product.tracking,
          sizes.map((size) => size.price !== null),
          pieceStates,
        ),
        lowStock,
        stockLimit: limit,
        availablePieces: pieceStates.filter((piece) => piece === 'available').length,
        lowSizes:
          lowStock && product.tracking === 'count'
            ? sizes.filter((size) => isLowStock(size.quantity, limit)).map(({ label, quantity }) => ({ label, quantity }))
            : [],
      };
    })
    .filter((product) => (filter === 'waiting_price' ? product.waitingPrice : filter === 'low_stock' ? product.lowStock : true));
}

/** The prices waiting for the Owner, oldest first, as the approvals screen lists them. */
export function practiceRequests(state: PracticeProducts): PendingRequest[] {
  return state.requests.flatMap((request): PendingRequest[] => {
    const now = requestState(state, request);
    if (!now) return [];
    const { product, size, piece, type } = now.target;
    const label = sizesOf(state, product).find((one) => one.id === size.id)!.label;
    return [
      {
        id: request.id,
        targetType: type === 'size' ? 'size_price' : 'piece_price',
        targetId: request.targetId,
        name: product.name,
        product: { id: product.id, code: product.code },
        target: piece ? `Piece ${piece.code}` : sizeName(label),
        before: request.before,
        after: request.price,
        waitingPieces: givesSizePriceToPieces(type, product)
          ? product.pieces.filter((one) => one.sizeId === size.id && waitsForSizePrice(one.state, one.price !== null)).length
          : 0,
        requestedBy: REQUESTER,
        createdAt: new Date(request.createdAt),
        stale: now.stale,
        nameTaken: false,
      },
    ];
  });
}
