import {
  catalogOffers,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  changeRequests,
  sizeValues,
  users,
  type ChangeTargetType,
  type ChangeValues,
} from '@argiva/db';
import {
  can,
  changeMode,
  checkOffer,
  hasOffer,
  indiaDate,
  offerFromColumns,
  isSameOffer,
  offerPrice,
  priceProblem,
  type Offer,
  type OfferTargetType,
  type SavedPrice,
} from '@argiva/domain';
import { and, asc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { notLowerMessage, OWN_REQUEST_WAITING, STALE_OFFER_MESSAGE } from '../../lib/refusal-messages';
import { formatRupees } from '../../lib/rupees';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditTransaction } from './audit';
import { findTarget, type PieceRow, type SizeRow } from './price-target';
import { savedPriceOf } from './product-reads';
import {
  auditSuperseded,
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  withdrawOwnRequest,
  type PricingDeps,
  type PricingRefusal,
  type PricingRefusalReason,
  type PricingResult,
  type SaveResult,
} from './pricing-shared';
import { findRow, type Row } from './product-reads';
import { supersedePriceRequests, touchProduct } from './product-writes';
import { readFor } from './read';

/**
 * Offers on a product (a percentage off), a size or a piece (a typed price before GST). The Owner's
 * apply at once; a Manager's become requests the Owner approves (change-requests.ts); a Catalog
 * Editor can only look. Each item has at most one offer: saving replaces it, and removing keeps the
 * row with no values so `version` keeps counting up. Which offer applies on a given day is worked out
 * when prices are read (domain `offers.ts`), so nothing here runs on a schedule. Only the target, the
 * version seen and the offer's own values come from the browser.
 */

export type { Offer } from '@argiva/domain';
export interface OfferTarget {
  type: OfferTargetType;
  id: string;
}

export interface SaveOfferInput {
  target: OfferTarget;
  /** The offer's `version` that the person was looking at; 0 when it had none. */
  expectedVersion: number;
  /** Null removes the offer. */
  offer: Offer | null;
}

type OfferRequestType = Extract<ChangeTargetType, 'product_offer' | 'size_offer' | 'piece_offer'>;
export const OFFER_REQUEST_TYPE: Record<OfferTargetType, OfferRequestType> = {
  product: 'product_offer',
  size: 'size_offer',
  piece: 'piece_offer',
};
const COLUMN = { product: catalogOffers.productId, size: catalogOffers.sizeId, piece: catalogOffers.pieceId } as const;
const ENTITY = { product: 'product', size: 'product_size', piece: 'piece' } as const;
const REQUEST_TYPES = Object.values(OFFER_REQUEST_TYPE);

const now = (deps: PricingDeps) => (deps.now ?? (() => new Date()))();

/** Only what an offer is made of, whatever else was sent with it. */
function pickOffer(value: Record<string, unknown>): Offer {
  const startsOn = value.startsOn === undefined ? null : value.startsOn;
  const endsOn = value.endsOn === undefined ? null : value.endsOn;
  return {
    ...(value.percentBasisPoints == null ? {} : { percentBasisPoints: value.percentBasisPoints as number }),
    ...(value.priceBeforeGstPaise == null ? {} : { priceBeforeGstPaise: value.priceBeforeGstPaise as number }),
    startsOn: startsOn as string | null,
    endsOn: endsOn as string | null,
  };
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

export function readTarget(target: unknown): OfferTarget | PricingRefusal {
  if (!isObject(target)) return refuse('invalid_details');
  const { type, id } = target;
  if (type !== 'product' && type !== 'size' && type !== 'piece') return refuse('invalid_details');
  if (!isId(id)) return refuse('not_found');
  return { type, id: id.toLowerCase() };
}

export const isRefusal = (value: object): value is PricingRefusal => 'ok' in value && value.ok === false;

/** What an offer is read from: the item, its product and, for a size or piece, its saved price. */
interface LoadedOffer {
  type: OfferTargetType;
  id: string;
  product: Row;
  size: SizeRow | null;
  piece: PieceRow | null;
  /** Of the size or piece; none for a product. */
  price: SavedPrice | null;
  /** "Whole product", "Size 12", "One size" or "Piece KADA-3". */
  label: string;
}

async function findOfferTarget(tx: AuditTransaction, target: OfferTarget): Promise<LoadedOffer | null> {
  if (target.type === 'product') {
    const [product] = await tx.select().from(catalogProducts).where(eq(catalogProducts.id, target.id));
    return product ? { type: 'product', id: product.id, product, size: null, piece: null, price: null, label: 'Whole product' } : null;
  }
  const loaded = await findTarget(tx, { type: target.type, id: target.id });
  return loaded ? { type: target.type, id: loaded.id, product: loaded.product, size: loaded.size, piece: loaded.piece, price: loaded.price, label: loaded.label } : null;
}

/** "Toe ring, Size 12" or "Toe ring, Whole product"; null if it no longer exists. */
export async function offerTargetName(tx: AuditTransaction, type: OfferTargetType, id: string): Promise<string | null> {
  const loaded = await findOfferTarget(tx, { type, id });
  return loaded ? `${loaded.product.name}, ${loaded.label}` : null;
}

type OfferRow = typeof catalogOffers.$inferSelect;

const offerOf = (row: OfferRow): Offer | null => offerFromColumns(row);

interface CurrentOffer {
  id: string;
  /** Goes up with every change, removal included. */
  version: number;
  /** Null when removed. */
  offer: Offer | null;
}

async function currentOffer(tx: AuditTransaction, type: OfferTargetType, id: string): Promise<CurrentOffer | null> {
  const [row] = await tx.select().from(catalogOffers).where(eq(COLUMN[type], id));
  return row ? { id: row.id, version: row.version, offer: offerOf(row) } : null;
}

type Refusal = { reason: PricingRefusalReason; message?: string };

/** The piece states in which a piece's price counts for an offer on its product. */
const PRICED_STATES: readonly PieceRow['state'][] = ['waiting_price', 'available'];

/** `hasPrice`, over rows already in hand. */
export const anyPriced = (sizes: readonly SizeRow[], pieces: readonly PieceRow[]): boolean =>
  sizes.some((size) => size.priceInput !== null) || pieces.some((piece) => piece.priceInput !== null && PRICED_STATES.includes(piece.state));

/** Whether any size, or piece still for sale, of the product has a saved price. */
async function hasPrice(tx: AuditTransaction, productId: string): Promise<boolean> {
  const sizes = await tx.$count(catalogProductSizes, and(eq(catalogProductSizes.productId, productId), isNotNull(catalogProductSizes.priceInput)));
  if (sizes > 0) return true;
  const pieces = await tx.$count(
    catalogPieces,
    and(eq(catalogPieces.productId, productId), isNotNull(catalogPieces.priceInput), inArray(catalogPieces.state, [...PRICED_STATES])),
  );
  return pieces > 0;
}

/**
 * Why this offer cannot be saved on this item as things are now, or null. Used to save it and again
 * to approve a request for it, so a request is held to every rule on the day it is approved.
 */
const offerRefusal = (tx: AuditTransaction, loaded: LoadedOffer, offer: Offer, today: string) =>
  judgeOffer(loaded, offer, today, () => hasPrice(tx, loaded.product.id));

type Judged = Pick<LoadedOffer, 'type' | 'product' | 'piece' | 'price'>;

/** `offerRefusal` against the item as given. `productPriced` is asked only for a whole-product offer. */
async function judgeOffer(loaded: Judged, offer: Offer, today: string, productPriced: () => boolean | Promise<boolean>): Promise<Refusal | null> {
  const { type, product, piece, price } = loaded;
  if (product.state === 'archived') return { reason: 'archived' };
  if (type === 'size') {
    const problem = priceProblem('size', product);
    if (problem) return { reason: problem };
  }
  if (piece && (piece.state === 'sold' || piece.state === 'withdrawn')) return { reason: 'offer_closed' };
  const problem = checkOffer(type, offer, today);
  if (problem) return { reason: problem };
  if (type === 'product') return (await productPriced()) ? null : { reason: 'offer_no_price' };
  if (!price) return { reason: 'offer_no_price' };
  if ('ignored' in offerPrice(price, offer)) return { reason: 'offer_not_lower', message: notLowerMessage(formatRupees(price.finalPaise)) };
  return null;
}

const refusalStop = ({ reason, message }: Refusal): never => stop(reason, message);

/** Writes the offer (or its removal) and records it, inside the caller's transaction. Returns the new version. */
export async function applyOffer(
  tx: AuditTransaction,
  loaded: LoadedOffer,
  current: CurrentOffer | null,
  offer: Offer | null,
  actorId: string,
  request?: { requestId: string; requestedBy: string },
): Promise<number> {
  const values = {
    percentBasisPoints: offer?.percentBasisPoints ?? null,
    priceBeforeGstPaise: offer?.priceBeforeGstPaise ?? null,
    startsOn: offer?.startsOn ?? null,
    endsOn: offer?.endsOn ?? null,
    updatedBy: actorId,
    updatedAt: sql`now()`,
  };
  let version: number;
  if (current) {
    const [updated] = await tx
      .update(catalogOffers)
      .set({ ...values, version: sql`${catalogOffers.version} + 1` })
      .where(and(eq(catalogOffers.id, current.id), eq(catalogOffers.version, current.version)))
      .returning({ version: catalogOffers.version });
    if (!updated) stop('stale');
    version = updated.version;
  } else {
    await tx.insert(catalogOffers).values({
      ...values,
      productId: loaded.type === 'product' ? loaded.id : null,
      sizeId: loaded.type === 'size' ? loaded.id : null,
      pieceId: loaded.type === 'piece' ? loaded.id : null,
    });
    version = 1;
  }
  const targetType = OFFER_REQUEST_TYPE[loaded.type];
  // An offer saved now takes the place of any request still waiting for this item.
  await supersedePriceRequests(tx, targetType, [loaded.id], actorId);
  await recordAudit(tx, {
    userId: actorId,
    action: offer ? 'offer.saved' : 'offer.removed',
    entityType: ENTITY[loaded.type],
    entityId: loaded.id,
    details: {
      productId: loaded.product.id,
      targetType,
      version,
      from: current?.offer ? JSON.stringify(current.offer) : null,
      to: offer ? JSON.stringify(offer) : null,
      ...request,
    },
  });
  return version;
}

/**
 * Takes away the offers of these sizes (recording each) and sets aside the requests waiting for them:
 * used when a size can no longer have an offer. Inside the caller's transaction, which holds the lock.
 */
export async function removeSizeOffers(tx: AuditTransaction, productId: string, sizeIds: string[], actorId: string): Promise<void> {
  if (!sizeIds.length) return;
  const product = await findRow(tx, productId);
  const rows = await tx.select().from(catalogOffers).where(inArray(catalogOffers.sizeId, sizeIds));
  for (const row of rows) {
    const offer = offerOf(row);
    if (!offer) continue;
    const loaded: LoadedOffer = { type: 'size', id: row.sizeId!, product, size: null, piece: null, price: null, label: '' };
    await applyOffer(tx, loaded, { id: row.id, version: row.version, offer }, null, actorId);
  }
  await supersedePriceRequests(tx, OFFER_REQUEST_TYPE.size, sizeIds, actorId);
}

/** What a request for an offer holds, besides the offer: the product's name, for lists. */
export interface OfferRequestValues {
  name: string;
  productId: string;
  /** Null asks for the offer to be removed. */
  offer: Offer | null;
}

/** Records a Manager's offer (or removal) as a request, replacing any request still waiting for the item. */
async function requestOffer(
  tx: AuditTransaction,
  loaded: LoadedOffer,
  current: CurrentOffer | null,
  offer: Offer | null,
  actorId: string,
): Promise<string> {
  const targetType = OFFER_REQUEST_TYPE[loaded.type];
  const replaced = await tx
    .update(changeRequests)
    .set({ status: 'superseded', decidedAt: sql`now()` })
    .where(and(eq(changeRequests.targetType, targetType), eq(changeRequests.targetId, loaded.id), eq(changeRequests.status, 'pending')))
    .returning({ id: changeRequests.id });
  const after: OfferRequestValues = { name: loaded.product.name, productId: loaded.product.id, offer };
  const baseVersion = current?.version ?? 0;
  const [request] = await tx
    .insert(changeRequests)
    .values({
      targetType,
      targetId: loaded.id,
      baseVersion,
      before: (current?.offer ?? null) as ChangeValues | null,
      after: after as unknown as ChangeValues,
      requestedBy: actorId,
    })
    .returning({ id: changeRequests.id });
  const requestId = request!.id;
  await auditSuperseded(
    tx,
    replaced.map((row) => row.id),
    actorId,
    { replacedBy: requestId, targetType, itemId: loaded.id },
  );
  await recordAudit(tx, {
    userId: actorId,
    action: 'change_request.created',
    entityType: 'change_request',
    entityId: requestId,
    details: {
      targetType,
      itemId: loaded.id,
      baseVersion,
      from: current?.offer ? JSON.stringify(current.offer) : null,
      to: JSON.stringify(after),
    },
  });
  return requestId;
}

/**
 * Saves the offer on a product, size or piece: applied at once for an Owner, recorded as a request
 * for a Manager, refused for anyone else. `offer: null` removes it. Saving what is in use is
 * "nothing changed", and for a Manager takes back their own waiting request.
 */
export async function saveOffer(viewer: Viewer, input: SaveOfferInput, deps: PricingDeps = defaultDeps()): Promise<SaveResult> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  if (!isObject(input)) return refuse('invalid_details');
  const target = readTarget(input.target);
  if (isRefusal(target)) return target;
  const { expectedVersion } = input;
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) return refuse('invalid_details');
  if (input.offer !== null && !isObject(input.offer)) return refuse(input.offer === undefined ? 'invalid_details' : 'invalid_offer_value');
  const wanted = input.offer === null ? null : pickOffer(input.offer);
  if (wanted) {
    const problem = checkOffer(target.type, wanted, indiaDate(now(deps)));
    if (problem) return refuse(problem);
  }

  return inTransaction<SaveResult>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.price');
    // The current role decides whether this is a change or a request.
    const mode = changeMode(actor.role);
    if (mode === 'none') stop('forbidden');
    await takePricingLock(tx);
    return saveOfferIn(tx, { id: actor.id, mode, touches: true }, target, expectedVersion, wanted, indiaDate(now(deps)));
  });
}

/**
 * `saveOffer` for one item, inside the caller's transaction, which holds the pricing lock and has
 * checked who `saver` is now. Refuses by throwing. `touches` marks the product as changed (see
 * `touchProduct`): not when many are saved in one go.
 */
export async function saveOfferIn(
  tx: AuditTransaction,
  saver: { id: string; mode: 'apply' | 'request'; touches: boolean },
  target: OfferTarget,
  expectedVersion: number,
  wanted: Offer | null,
  today: string,
): Promise<Extract<SaveResult, { ok: true }>> {
  const { id: actorId, mode, touches } = saver;
  const loaded = await findOfferTarget(tx, target);
  if (!loaded) stop('not_found');
  const current = await currentOffer(tx, target.type, target.id);
  if ((current?.version ?? 0) !== expectedVersion) stop('stale');
  const inUse = current?.offer ?? null;
  if (wanted === null ? inUse === null : inUse !== null && isSameOffer(inUse, wanted)) {
    if (mode !== 'request') stop('nothing_changed');
    return withdrawOwnRequest(tx, OFFER_REQUEST_TYPE[target.type], loaded.id, actorId);
  }
  // Taking an offer away is always allowed; putting one on has to meet every rule.
  if (wanted) {
    const refusal = await offerRefusal(tx, loaded, wanted, today);
    if (refusal) refusalStop(refusal);
  }
  if (mode === 'apply') {
    const version = await applyOffer(tx, loaded, current, wanted, actorId);
    if (touches) await touchProduct(tx, loaded.product.id, actorId);
    return { ok: true, status: 'applied', id: loaded.id, version };
  }
  // Asking again for what the person already asked for changes nothing: their first request stays.
  const own = await tx
    .select({ after: changeRequests.after })
    .from(changeRequests)
    .where(
      and(
        eq(changeRequests.targetType, OFFER_REQUEST_TYPE[target.type]),
        eq(changeRequests.targetId, loaded.id),
        eq(changeRequests.status, 'pending'),
        eq(changeRequests.requestedBy, actorId),
      ),
    );
  for (const { after } of own) {
    const asked = requestedOffer(after);
    if (asked !== undefined && (wanted === null ? asked === null : asked !== null && isSameOffer(asked, wanted))) {
      stop('nothing_changed', OWN_REQUEST_WAITING);
    }
  }
  return { ok: true, status: 'requested', requestId: await requestOffer(tx, loaded, current, wanted, actorId) };
}

export interface OfferRequestState {
  loaded: LoadedOffer;
  current: CurrentOffer | null;
  /** What the request asks for: an offer, or null to remove it. */
  offer: Offer | null;
  /** Approving would be refused now. */
  stale: boolean;
  /** The refusal approving would give, when stale. */
  refusal: Refusal | null;
  /** False when the stored request cannot be read. */
  readable: boolean;
}

/** The offer a stored request holds: null to remove it, undefined when it cannot be read. */
export function requestedOffer(after: unknown): Offer | null | undefined {
  if (!isObject(after) || !('offer' in after)) return undefined;
  if (after.offer === null) return null;
  return isObject(after.offer) ? pickOffer(after.offer) : undefined;
}

/** The offer as stored in a request's `before`, or null. */
export function previousOffer(before: unknown): Offer | null {
  const offer = isObject(before) ? pickOffer(before) : null;
  return hasOffer(offer) ? offer : null;
}

/**
 * How a waiting offer request stands now: the item, the offer in use, and, as of this moment, whether
 * approving would be refused (the offer changed since, or a rule no longer holds). Null when the
 * item no longer exists.
 */
export async function offerRequestState(
  tx: AuditTransaction,
  request: { targetId: string | null; baseVersion: number; after: unknown },
  type: OfferTargetType,
  at: Date,
): Promise<OfferRequestState | null> {
  if (!request.targetId) return null;
  const loaded = await findOfferTarget(tx, { type, id: request.targetId });
  if (!loaded) return null;
  const current = await currentOffer(tx, type, loaded.id);
  const judged = await judgeOfferRequest(loaded, current?.version ?? 0, request, indiaDate(at), () => hasPrice(tx, loaded.product.id));
  return { loaded, current, ...judged, stale: judged.refusal !== null };
}

/**
 * `offerRequestState` for many requests at once, by request id, with a handful of reads in all. A
 * request whose product, size or piece no longer exists is left out.
 */
export async function offerRequestStates(
  tx: AuditTransaction,
  wanted: { request: { id: string; targetId: string | null; baseVersion: number; after: unknown }; type: OfferTargetType }[],
  at: Date,
): Promise<Map<string, OfferRequestState>> {
  const states = new Map<string, OfferRequestState>();
  if (!wanted.length) return states;
  const idsOf = (type: OfferTargetType) => wanted.flatMap((one) => (one.type === type ? (one.request.targetId ?? []) : []));
  const pieceRows = await tx
    .select({ piece: catalogPieces, productId: catalogProductSizes.productId })
    .from(catalogPieces)
    .innerJoin(catalogProductSizes, eq(catalogProductSizes.id, catalogPieces.sizeId))
    .where(inArray(catalogPieces.id, idsOf('piece')));
  const sizeIds = [...idsOf('size'), ...pieceRows.map(({ piece }) => piece.sizeId)];
  const ownSizes = await tx
    .select({ size: catalogProductSizes, value: sizeValues.label })
    .from(catalogProductSizes)
    .leftJoin(sizeValues, eq(sizeValues.id, catalogProductSizes.sizeValueId))
    .where(inArray(catalogProductSizes.id, sizeIds));
  const productIds = [...new Set([...idsOf('product'), ...ownSizes.map(({ size }) => size.productId)])];
  const products = await tx.select().from(catalogProducts).where(inArray(catalogProducts.id, productIds));
  // Only a whole-product offer asks whether the product has any price.
  const priceSizes = await tx.select().from(catalogProductSizes).where(inArray(catalogProductSizes.productId, idsOf('product')));
  const pricePieces = await tx.select().from(catalogPieces).where(inArray(catalogPieces.productId, idsOf('product')));
  const offerRows = await tx
    .select()
    .from(catalogOffers)
    .where(or(inArray(COLUMN.product, idsOf('product')), inArray(COLUMN.size, idsOf('size')), inArray(COLUMN.piece, idsOf('piece'))));

  const productById = new Map(products.map((row) => [row.id, row]));
  const sizeById = new Map(ownSizes.map((row) => [row.size.id, row]));
  const pieceById = new Map(pieceRows.map((row) => [row.piece.id, row.piece]));
  const loadedOf = (type: OfferTargetType, id: string): LoadedOffer | null => {
    if (type === 'product') {
      const product = productById.get(id);
      return product ? { type, id, product, size: null, piece: null, price: null, label: 'Whole product' } : null;
    }
    const piece = type === 'piece' ? pieceById.get(id) : undefined;
    const found = sizeById.get(type === 'piece' ? (piece?.sizeId ?? '') : id);
    const product = found && productById.get(found.size.productId);
    if (!found || !product) return null;
    const { size, value } = found;
    const label = piece ? `Piece ${piece.code}` : size.sizeValueId ? `Size ${value ?? '?'}` : 'One size';
    return { type, id, product, size, piece: piece ?? null, price: savedPriceOf(piece ?? size), label };
  };

  const today = indiaDate(at);
  for (const { request, type } of wanted) {
    const loaded = request.targetId ? loadedOf(type, request.targetId) : null;
    if (!loaded) continue;
    const row = offerRows.find((one) => (type === 'product' ? one.productId : type === 'size' ? one.sizeId : one.pieceId) === loaded.id);
    const current = row ? { id: row.id, version: row.version, offer: offerOf(row) } : null;
    const priced = () =>
      anyPriced(
        priceSizes.filter((size) => size.productId === loaded.product.id),
        pricePieces.filter((piece) => piece.productId === loaded.product.id),
      );
    const judged = await judgeOfferRequest(loaded, current?.version ?? 0, request, today, priced);
    states.set(request.id, { loaded, current, ...judged, stale: judged.refusal !== null });
  }
  return states;
}

/**
 * The test approval applies to an offer request, against the item and the offer version as given:
 * read from the database to approve, or as earlier approvals would leave them for the preview.
 */
export async function judgeOfferRequest(
  loaded: Judged,
  currentVersion: number,
  request: { baseVersion: number; after: unknown },
  today: string,
  productPriced: () => boolean | Promise<boolean>,
): Promise<Pick<OfferRequestState, 'offer' | 'refusal' | 'readable'>> {
  const offer = requestedOffer(request.after);
  const out = (refusal: Refusal | null, readable = true) => ({ offer: offer ?? null, refusal, readable });
  if (offer === undefined) return out({ reason: 'stale', message: STALE_OFFER_MESSAGE }, false);
  if (currentVersion !== request.baseVersion) return out({ reason: 'stale', message: STALE_OFFER_MESSAGE });
  // Taking an offer away is always allowed.
  if (offer === null) return out(null);
  return out(await judgeOffer(loaded, offer, today, productPriced));
}

export interface OfferView {
  /** 0 when the item has never had one. */
  version: number;
  /** Null for none, or a removed one. */
  offer: Offer | null;
}

export interface WaitingOffer {
  id: string;
  targetType: OfferRequestType;
  /** Null when the request is to remove the offer. */
  offer: Offer | null;
  requestedBy: { id: string; name: string };
  createdAt: Date;
}

export interface ProductOffers {
  /** The date in India that offers are read against. */
  today: string;
  product: OfferView;
  /** By size id and piece id: every one of the product's, with or without an offer. */
  sizes: Record<string, OfferView>;
  pieces: Record<string, OfferView>;
  /** Offer requests waiting for the Owner, by the id of the product, size or piece. Empty for a role that may not set prices. */
  waiting: Record<string, WaitingOffer>;
}

/**
 * The offers on a product and its sizes and pieces, for anyone who may see products; the requests
 * waiting only for those who may set prices.
 */
export async function listOffers(
  viewer: Viewer,
  productId: string,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<ProductOffers>> {
  if (!mayAttempt(viewer, 'products.view')) return refuse('forbidden');
  if (!isId(productId)) return refuse('not_found');
  return readFor<PricingResult<ProductOffers>>(deps, viewer, 'products.view', async (db, role) => {
    const [[product], sizeRows, pieceRows] = await Promise.all([
      db.select({ id: catalogProducts.id }).from(catalogProducts).where(eq(catalogProducts.id, productId)),
      db.select({ id: catalogProductSizes.id }).from(catalogProductSizes).where(eq(catalogProductSizes.productId, productId)),
      db.select({ id: catalogPieces.id }).from(catalogPieces).where(eq(catalogPieces.productId, productId)),
    ]);
    if (!product) stop('not_found');
    const sizeIds = sizeRows.map((row) => row.id);
    const pieceIds = pieceRows.map((row) => row.id);
    // Waiting offers go only to those who may set prices, by the role in the database.
    const readWaiting = async () =>
      can(await role, 'products.price')
        ? db
            .select({ request: changeRequests, requesterName: users.name })
            .from(changeRequests)
            .innerJoin(users, eq(users.id, changeRequests.requestedBy))
            .where(
              and(
                eq(changeRequests.status, 'pending'),
                inArray(changeRequests.targetType, REQUEST_TYPES),
                inArray(changeRequests.targetId, [productId, ...sizeIds, ...pieceIds]),
              ),
            )
            .orderBy(asc(changeRequests.createdAt), asc(changeRequests.id))
        : [];
    const [rows, waitingRows] = await Promise.all([
      db
        .select()
        .from(catalogOffers)
        .where(
          or(
            eq(catalogOffers.productId, productId),
            sizeIds.length ? inArray(catalogOffers.sizeId, sizeIds) : undefined,
            pieceIds.length ? inArray(catalogOffers.pieceId, pieceIds) : undefined,
          ),
        ),
      readWaiting(),
    ]);
    const none = (): OfferView => ({ version: 0, offer: null });
    const view = (row: OfferRow | undefined): OfferView => (row ? { version: row.version, offer: offerOf(row) } : none());
    return {
      ok: true,
      today: indiaDate(now(deps)),
      product: view(rows.find((row) => row.productId === productId)),
      sizes: Object.fromEntries(sizeIds.map((id) => [id, view(rows.find((row) => row.sizeId === id))])),
      pieces: Object.fromEntries(pieceIds.map((id) => [id, view(rows.find((row) => row.pieceId === id))])),
      waiting: Object.fromEntries(
        waitingRows.map(({ request, requesterName }) => [
          request.targetId!,
          {
            id: request.id,
            targetType: request.targetType as OfferRequestType,
            offer: requestedOffer(request.after) ?? null,
            requestedBy: { id: request.requestedBy, name: requesterName },
            createdAt: request.createdAt,
          },
        ]),
      ),
    };
  });
}
