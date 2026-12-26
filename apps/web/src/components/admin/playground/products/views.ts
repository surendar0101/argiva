/**
 * Practice data in the shapes the real screens take, so the practice screens can show it with the
 * same parts. The list's rows are in practice-list.ts.
 */
import {
  givesSizePriceToPieces,
  hasOffer,
  indiaDate,
  waitsForSizePrice,
  type OfferTargetType,
} from '@argiva/domain';
import { sizeName } from '../../../../lib/product-labels';
import type { PendingRequest } from '../../../../server/admin/change-requests';
import type { OfferView, ProductOffers, WaitingOffer } from '../../../../server/admin/offers';
import type { ProductView } from '../../../../server/admin/product-reads';
import type { ProductChoices } from '../../products/choices';
import type { PhotoUrls } from './photo-urls';
import { offerOf, offerRequestState } from './offer-actions';
import { withRates, waitingRates } from './price-actions';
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

/** The prices waiting for the Owner, oldest first, as the approvals screen lists them. */
export function practiceRequests(state: PracticeProducts, now: Date = new Date()): PendingRequest[] {
  const rates = ratesWaiting(state);
  const prices = pricesWaiting(state);
  const offers = offersWaiting(state, now);
  // Oldest first, prices before offers made at the same moment.
  return [...rates, ...prices, ...offers].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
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
        batchId: null,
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

/** The new rates waiting with a batch, as changes to their silver categories. */
function ratesWaiting(state: PracticeProducts): PendingRequest[] {
  return state.rateRequests.flatMap((request): PendingRequest[] => {
    const current = state.silver.find((one) => one.id === request.silverCategoryId);
    if (!current) return [];
    const { name, purity, purityVerified, finish, lines, active } = current;
    const draft = { name, purity, purityVerified, finish, lines, active };
    return [
      {
        id: request.id,
        targetType: 'silver_category',
        targetId: current.id,
        batchId: request.batchId,
        name: current.name,
        before: structuredClone({ ...draft, ratePaisePerGram: request.before }),
        after: structuredClone({ ...draft, ratePaisePerGram: request.ratePaisePerGram }),
        requestedBy: REQUESTER,
        createdAt: new Date(request.createdAt),
        stale: (current.version ?? 1) !== request.baseVersion,
        nameTaken: false,
      },
    ];
  });
}

/** The state a batch's prices are judged in: with its rates that can still be applied. */
function withBatchRates(state: PracticeProducts, batchId: string | undefined): PracticeProducts {
  const waiting = state.rateRequests.filter(
    (one) => one.batchId === batchId && (state.silver.find((silver) => silver.id === one.silverCategoryId)?.version ?? 1) === one.baseVersion,
  );
  return withRates(state, new Map(waiting.map((one) => [one.silverCategoryId, one.ratePaisePerGram])));
}

function pricesWaiting(state: PracticeProducts): PendingRequest[] {
  return state.requests.flatMap((request): PendingRequest[] => {
    const now = requestState(withBatchRates(state, request.batchId), request);
    if (!now) return [];
    const { product, size, piece, type } = now.target;
    const label = sizesOf(state, product).find((one) => one.id === size.id)!.label;
    const batchRate = state.rateRequests.some((one) => one.batchId === request.batchId);
    // Out of date only until a newer request for the same rate is approved.
    const later = now.stale && request.batchId && !batchRate ? requestState(withRates(state, waitingRates(state)), request) : null;
    return [
      {
        ...(later && !later.stale && later.price ? { overtaken: true } : {}),
        id: request.id,
        targetType: type === 'size' ? 'size_price' : 'piece_price',
        targetId: request.targetId,
        batchId: request.batchId ?? null,
        batchRate,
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
