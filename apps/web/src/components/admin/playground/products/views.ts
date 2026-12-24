/**
 * Practice data in the shapes the real screens take, so the practice screens can show it with the
 * same parts. The lists, filters and warnings are worked out as the real ones are.
 */
import {
  activeOffer,
  givesSizePriceToPieces,
  hasLowStock,
  hasOffer,
  indiaDate,
  isLowStock,
  isWaitingForPrice,
  waitsForSizePrice,
  type Offer,
  type OfferTargetType,
} from '@argiva/domain';
import { sizeName } from '../../../../lib/product-labels';
import type { PendingRequest } from '../../../../server/admin/change-requests';
import type { OfferView, ProductOffers, WaitingOffer } from '../../../../server/admin/offers';
import type { ProductFilter, ProductSummary, ProductView } from '../../../../server/admin/product-reads';
import type { ProductChoices } from '../../products/choices';
import type { PhotoUrls } from './photo-urls';
import { offerOf, offerRequestState } from './offer-actions';
import { requestState, targetLabel } from './pricing';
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

/** The size of the picture is not known without loading it, so the page lets it take its own height. */
const SHOWN_WIDTH = 400;
const SHOWN_HEIGHT = 300;

/** `urls` holds the pictures of this page; photos it does not hold are shown as not kept. */
export function practiceView(state: PracticeProducts, productId: string, urls?: PhotoUrls): ProductView | null {
  const product = state.products.find((one) => one.id === productId);
  if (!product) return null;
  const copy = structuredClone(product);
  const { sizes, pieces, photos, createdAt, updatedAt, ...details } = copy;
  delete (details as Partial<PracticeProduct>).nextPieceNumber;
  const silver = state.silver.find((one) => one.id === product.silverCategoryId);
  delete (details as Partial<PracticeProduct>).stateVersion;
  delete (details as Partial<PracticeProduct>).archivedFrom;
  delete (details as Partial<PracticeProduct>).archivedAt;
  const version = product.version ?? 1;
  return {
    ...details,
    version,
    createdAt: new Date(createdAt),
    updatedAt: new Date(updatedAt),
    composition: silver
      ? { purity: silver.purity, purityVerified: silver.purityVerified, finish: silver.finish }
      : { purity: product.purity!, purityVerified: product.purityVerified ?? false, finish: product.finish! },
    photos: photos.map(({ id, alt, pieceId }) => ({
      id,
      alt,
      pieceId,
      src: urls?.get(id) ?? '',
      width: SHOWN_WIDTH,
      height: SHOWN_HEIGHT,
    })),
    sizes: sizesOf(state, { ...product, sizes }).map((size) => ({ ...size, version: size.version ?? 1 })),
    // Shorter codes first, so CODE-10 follows CODE-9.
    pieces: pieces
      .sort((a, b) => a.code.length - b.code.length || a.code.localeCompare(b.code))
      .map((piece) => ({ ...piece, version: piece.version ?? 1 })),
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

const offerIn = (state: PracticeProducts, type: OfferTargetType, id: string): Offer | null => {
  const offer = offerOf(state, type, id)?.offer ?? null;
  return hasOffer(offer) ? offer : null;
};

/** Whether any piece for sale (by piece) or size (by count) has an offer running that is below its price. */
function onOffer(state: PracticeProducts, product: PracticeProduct, today: string): boolean {
  const items =
    product.tracking === 'piece'
      ? product.pieces.filter((piece) => piece.state === 'waiting_price' || piece.state === 'available').map((piece) => ({ size: piece.sizeId, piece: piece.id, price: piece.price }))
      : product.sizes.map((size) => ({ size: size.id, piece: null, price: size.price }));
  return items.some((item) => {
    const active = activeOffer(
      item.price,
      {
        product: offerIn(state, 'product', product.id),
        size: offerIn(state, 'size', item.size),
        piece: item.piece ? offerIn(state, 'piece', item.piece) : null,
      },
      today,
    );
    return active !== null && !('ignored' in active);
  });
}

/** The offers on a product and its sizes and pieces, and the requests waiting, as the price step shows them. */
export function practiceOffers(state: PracticeProducts, productId: string, now: Date = new Date()): ProductOffers {
  const product = state.products.find((one) => one.id === productId);
  const view = (type: OfferTargetType, id: string): OfferView => {
    const row = offerOf(state, type, id);
    return { version: row?.version ?? 0, offer: row && hasOffer(row.offer) ? structuredClone(row.offer) : null };
  };
  const waiting: Record<string, WaitingOffer> = {};
  for (const request of state.offerRequests) {
    if (!product || ![product.id, ...product.sizes.map((one) => one.id), ...product.pieces.map((one) => one.id)].includes(request.targetId)) continue;
    waiting[request.targetId] = {
      id: request.id,
      targetType: `${request.type}_offer` as const,
      offer: request.offer ? structuredClone(request.offer) : null,
      requestedBy: REQUESTER,
      createdAt: new Date(request.createdAt),
    };
  }
  return {
    today: indiaDate(now),
    product: view('product', productId),
    sizes: Object.fromEntries((product?.sizes ?? []).map((size) => [size.id, view('size', size.id)])),
    pieces: Object.fromEntries((product?.pieces ?? []).map((piece) => [piece.id, view('piece', piece.id)])),
    waiting,
  };
}

/** Products by name. Archived ones appear only under the `archived` filter. */
export function practiceSummaries(
  state: PracticeProducts,
  { search, filter }: { search?: string | undefined; filter?: ProductFilter | undefined } = {},
  now: Date = new Date(),
): ProductSummary[] {
  const today = indiaDate(now);
  const wanted = search?.trim().toLowerCase() ?? '';
  return byName(state.products)
    .filter((product) => (filter === 'archived') === (product.state === 'archived'))
    .filter((product) => (filter !== 'draft' && filter !== 'published') || product.state === filter)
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
        version: product.version ?? 1,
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
        photo: null,
        onOffer: onOffer(state, product, today),
      };
    })
    .filter((product) => (filter === 'waiting_price' ? product.waitingPrice : filter === 'low_stock' ? product.lowStock : true));
}

/** The prices waiting for the Owner, oldest first, as the approvals screen lists them. */
export function practiceRequests(state: PracticeProducts, now: Date = new Date()): PendingRequest[] {
  const prices = pricesWaiting(state);
  const offers = offersWaiting(state, now);
  // Oldest first, prices before offers made at the same moment.
  return [...prices, ...offers].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

function offersWaiting(state: PracticeProducts, now: Date): PendingRequest[] {
  return state.offerRequests.flatMap((request): PendingRequest[] => {
    const standing = offerRequestState(state, request, now);
    if (!standing) return [];
    const { target } = standing;
    return [
      {
        id: request.id,
        targetType: `${request.type}_offer` as const,
        targetId: request.targetId,
        before: request.before && hasOffer(request.before) ? request.before : null,
        after: request.offer,
        removes: request.offer === null,
        normal: target.price,
        product: { id: target.product.id, code: target.product.code },
        target: target.type === 'product' ? 'Whole product' : targetLabel(state, { product: target.product, size: target.size!, piece: target.piece }),
        name: target.product.name,
        requestedBy: REQUESTER,
        createdAt: new Date(request.createdAt),
        stale: standing.refusal !== null,
        nameTaken: false,
      },
    ];
  });
}

function pricesWaiting(state: PracticeProducts): PendingRequest[] {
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
          ? product.pieces.filter(
              (one) =>
                one.sizeId === size.id &&
                waitsForSizePrice(one.state, one.price !== null) &&
                !state.requests.some((other) => other.targetId === one.id),
            ).length
          : 0,
        requestedBy: REQUESTER,
        createdAt: new Date(request.createdAt),
        stale: now.stale,
        nameTaken: false,
      },
    ];
  });
}
