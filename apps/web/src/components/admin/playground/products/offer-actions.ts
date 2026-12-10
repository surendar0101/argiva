/**
 * Practice offers, by the rules of the real service (server/admin/offers.ts, whose pure rules live in
 * `@argiva/domain`): the Owner's apply at once, a Manager's wait for the Owner, a Catalog Editor has
 * neither. Dates are whole days in India. Which offer applies is worked out when it is read, so
 * nothing here runs on a schedule.
 */
import {
  changeMode,
  checkOffer,
  hasOffer,
  indiaDate,
  isSameOffer,
  offerPrice,
  priceProblem,
  type Offer,
  type OfferTargetType,
  type SavedPrice,
} from '@argiva/domain';
import { notLowerMessage, OWN_REQUEST_WAITING, STALE_OFFER_MESSAGE, type PricingRefusalReason } from '../../../../lib/refusal-messages';
import { formatRupees } from '../../../../lib/rupees';
import { change, dropOfferRequests, newId, refused, stop, touch } from './change';
import type { Outcome, PracticeOffer, PracticeOfferRequest, PracticeProduct, PracticeProducts, TryAs } from './types';

export interface SaveOfferInput {
  target: { type: OfferTargetType; id: string };
  /** The offer's `version` the person was looking at; 0 when it had none. */
  expectedVersion: number;
  /** Null removes the offer. */
  offer: Offer | null;
}

/** What an offer is read from: the product, and for a size or piece the saved price. */
export interface OfferTarget {
  type: OfferTargetType;
  id: string;
  product: PracticeProduct;
  piece: PracticeProduct['pieces'][number] | null;
  size: PracticeProduct['sizes'][number] | null;
  /** The size's or piece's price in use; none for a product. */
  price: SavedPrice | null;
}

export function findOfferTarget(state: PracticeProducts, type: OfferTargetType, id: string): OfferTarget | null {
  for (const product of state.products) {
    if (type === 'product') {
      if (product.id === id) return { type, id, product, piece: null, size: null, price: null };
      continue;
    }
    if (type === 'size') {
      const size = product.sizes.find((one) => one.id === id);
      if (size) return { type, id, product, piece: null, size, price: size.price };
      continue;
    }
    const piece = product.pieces.find((one) => one.id === id);
    if (piece) return { type, id, product, piece, size: product.sizes.find((one) => one.id === piece.sizeId) ?? null, price: piece.price };
  }
  return null;
}

/** The offer row of a target, if it ever had one. */
export const offerOf = (state: PracticeProducts, type: OfferTargetType, id: string): PracticeOffer | undefined =>
  state.offers.find((one) => one.type === type && one.targetId === id);

export const requestFor = (state: PracticeProducts, type: OfferTargetType, id: string): PracticeOfferRequest | undefined =>
  state.offerRequests.find((one) => one.type === type && one.targetId === id);

type Refusal = { reason: PricingRefusalReason; message?: string };

/** Whether any size, or piece still for sale, of the product has a saved price. */
const hasPrice = (product: PracticeProduct) =>
  product.sizes.some((size) => size.price !== null) ||
  product.pieces.some((piece) => piece.price !== null && (piece.state === 'waiting_price' || piece.state === 'available'));

/**
 * Why this offer cannot be saved on this item as things are now, or null. Used to save it and again
 * to approve a request for it, so a request is held to every rule on the day it is approved.
 */
export function offerRefusal(target: OfferTarget, offer: Offer, today: string): Refusal | null {
  const { type, product, piece, price } = target;
  if (product.state === 'archived') return { reason: 'archived' };
  if (type === 'size') {
    const problem = priceProblem('size', product);
    if (problem) return { reason: problem };
  }
  if (piece && (piece.state === 'sold' || piece.state === 'withdrawn')) return { reason: 'offer_closed' };
  const problem = checkOffer(type, offer, today);
  if (problem) return { reason: problem };
  if (type === 'product') return hasPrice(product) ? null : { reason: 'offer_no_price' };
  if (!price) return { reason: 'offer_no_price' };
  if ('ignored' in offerPrice(price, offer)) return { reason: 'offer_not_lower', message: notLowerMessage(formatRupees(price.finalPaise)) };
  return null;
}

const refusalStop = ({ reason, message }: Refusal): never => stop(reason, message);

/** Writes the offer (or its removal) and sets aside any request waiting for the item. */
export function applyOffer(state: PracticeProducts, target: OfferTarget, offer: Offer | null): void {
  const current = offerOf(state, target.type, target.id);
  if (current) {
    current.offer = offer;
    current.version += 1;
  } else {
    state.offers.push({ type: target.type, targetId: target.id, version: 1, offer });
  }
  state.offerRequests = state.offerRequests.filter((one) => !(one.type === target.type && one.targetId === target.id));
  touch(target.product);
}

/**
 * Takes away the offers of a product's sizes and sets aside the requests waiting for them: used when
 * a size can no longer have an offer, as the real `removeSizeOffers` does.
 */
export function removeSizeOffers(state: PracticeProducts, product: PracticeProduct): void {
  const ids = product.sizes.map((size) => size.id);
  for (const row of state.offers) {
    if (row.type === 'size' && ids.includes(row.targetId) && row.offer && hasOffer(row.offer)) {
      row.offer = null;
      row.version += 1;
    }
  }
  dropOfferRequests(state, ids);
}

const pick = (offer: Offer): Offer => ({
  ...(offer.percentBasisPoints == null ? {} : { percentBasisPoints: offer.percentBasisPoints }),
  ...(offer.priceBeforeGstPaise == null ? {} : { priceBeforeGstPaise: offer.priceBeforeGstPaise }),
  startsOn: offer.startsOn ?? null,
  endsOn: offer.endsOn ?? null,
});

/**
 * Sets (Owner), asks for (Manager) or removes (`offer: null`) the offer on a product, size or piece.
 * Saving what is in use is "nothing changed", and for a Manager takes back their waiting request.
 */
export function saveOffer(state: PracticeProducts, tryAs: TryAs, input: SaveOfferInput, now: Date = new Date()): Outcome {
  const mode = changeMode(tryAs);
  if (mode === 'none') return refused('forbidden');
  const { expectedVersion } = input;
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) return refused('invalid_details');
  const wanted = input.offer === null ? null : pick(input.offer);
  const today = indiaDate(now);
  if (wanted) {
    const problem = checkOffer(input.target.type, wanted, today);
    if (problem) return refused(problem);
  }
  return change(state, tryAs, 'products.price', (next) => {
    const target = findOfferTarget(next, input.target.type, input.target.id) ?? stop('not_found');
    const current = offerOf(next, target.type, target.id);
    if ((current?.version ?? 0) !== expectedVersion) stop('stale');
    const inUse = current?.offer && hasOffer(current.offer) ? current.offer : null;
    if (wanted === null ? inUse === null : inUse !== null && isSameOffer(inUse, wanted)) {
      if (mode !== 'request') stop('nothing_changed');
      // The Manager sending what is in use takes back the request waiting for it.
      if (!requestFor(next, target.type, target.id)) stop('nothing_changed');
      next.offerRequests = next.offerRequests.filter((one) => !(one.type === target.type && one.targetId === target.id));
      return { status: 'withdrawn' };
    }
    // Taking an offer away is always allowed; putting one on has to meet every rule.
    if (wanted) {
      const refusal = offerRefusal(target, wanted, today);
      if (refusal) refusalStop(refusal);
    }
    if (mode === 'apply') {
      applyOffer(next, target, wanted);
      return { status: 'applied' };
    }
    // Asking again for what is already waiting changes nothing: the first request stays.
    const waiting = requestFor(next, target.type, target.id);
    if (waiting && (wanted === null ? waiting.offer === null : waiting.offer !== null && isSameOffer(waiting.offer, wanted))) {
      stop('nothing_changed', OWN_REQUEST_WAITING);
    }
    next.offerRequests = next.offerRequests.filter((one) => !(one.type === target.type && one.targetId === target.id));
    next.offerRequests.push({
      id: newId(),
      type: target.type,
      targetId: target.id,
      baseVersion: current?.version ?? 0,
      before: current?.offer ? structuredClone(current.offer) : null,
      offer: wanted,
      createdAt: now.toISOString(),
    });
    return { status: 'requested' };
  });
}

/** How a waiting offer request stands now: whether approving would be refused, and why. */
export function offerRequestState(
  state: PracticeProducts,
  request: PracticeOfferRequest,
  now: Date = new Date(),
): { target: OfferTarget; refusal: Refusal | null } | null {
  const target = findOfferTarget(state, request.type, request.targetId);
  if (!target) return null;
  if ((offerOf(state, request.type, request.targetId)?.version ?? 0) !== request.baseVersion) {
    return { target, refusal: { reason: 'stale', message: STALE_OFFER_MESSAGE } };
  }
  // Taking an offer away is always allowed.
  if (request.offer === null) return { target, refusal: null };
  return { target, refusal: offerRefusal(target, request.offer, indiaDate(now)) };
}

/** Approves or rejects one offer request, on a copy that the caller keeps or drops. */
export function decideOfferRequest(next: PracticeProducts, request: PracticeOfferRequest, decision: 'approve' | 'reject', now: Date = new Date()): void {
  if (decision === 'reject') {
    next.offerRequests = next.offerRequests.filter((one) => one.id !== request.id);
    return;
  }
  const standing = offerRequestState(next, request, now) ?? stop('not_found');
  // Every rule is checked again as of now, not as of the day it was asked for.
  if (standing.refusal) refusalStop(standing.refusal);
  applyOffer(next, standing.target, request.offer);
}
