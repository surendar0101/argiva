import { catalogPieces, catalogProductSizes, changeRequests, chargeTemplates, silverCategories, users, type ChangeTargetType } from '@argiva/db';
import { givesSizePriceToPieces, type Offer, type OfferTargetType, type SavedPrice } from '@argiva/domain';
import { and, asc, eq, inArray, not, sql } from 'drizzle-orm';
import { MAX_NOTE_LENGTH, PLAIN_TEXT } from '../../lib/pricing-limits';
import { STALE_PRICE_MESSAGE } from '../../lib/refusal-messages';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditTransaction } from './audit';
import { categoryKind, type CategoryDraft } from './categories';
import {
  applyChange,
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  Refused,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  type ItemKind,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';
import {
  applyOffer,
  offerRequestState,
  offerRequestStates,
  offerTargetName,
  previousOffer,
  requestedOffer,
  type OfferRequestState,
} from './offers';
import { findTarget, type PriceTargetType } from './price-target';
import { applyPrice, priceRequestClosed, priceRequestState, takesSizePrice } from './prices';
import { touchProduct } from './product-writes';
import { readSavedPrice, requestedPrice } from './saved-price';
import { templateKind, type TemplateDraft } from './templates';

/**
 * Changes a Manager has asked for: categories, charge templates, size and piece prices, and offers. Only an
 * Owner approves or rejects them. Approving applies the change only if the item is still the version
 * the Manager started from, so nothing newer is ever overwritten. A price is also worked out again,
 * and approval is refused if what it was worked out from has changed.
 */

export type Decision = 'approve' | 'reject';

type Requested =
  | { targetType: 'silver_category'; before: CategoryDraft | null; after: CategoryDraft }
  | { targetType: 'charge_template'; before: TemplateDraft | null; after: TemplateDraft }
  | {
      targetType: 'size_price' | 'piece_price';
      targetId: string;
      /** The saved price when the request was made. */
      before: SavedPrice | null;
      /** Null if the stored request cannot be read; it is then out of date, and can only be rejected. */
      after: SavedPrice | null;
      /** How many pieces waiting for a price approving would put on sale (piece-rate size prices). */
      waitingPieces: number;
      product: { id: string; code: string };
      /** "Size 12", "One size" or "Piece KADA-3". */
      target: string;
      /** A new silver rate waits in its batch, so it can only be approved with the batch. */
      batchRate?: boolean;
      /** Its batch's rate was replaced by a waiting request for the same rate: it can be approved after that one. */
      overtaken?: boolean;
    }
  | {
      targetType: 'product_offer' | 'size_offer' | 'piece_offer';
      targetId: string;
      /** The offer in use when the request was made; null if there was none. */
      before: Offer | null;
      /** The offer asked for; null when `removes` or when the stored request cannot be read. */
      after: Offer | null;
      /** The request is to take the offer away. */
      removes: boolean;
      /** The price in use of a size or piece, to compare the offer with; null for a whole product. */
      normal: SavedPrice | null;
      product: { id: string; code: string };
      /** "Whole product", "Size 12", "One size" or "Piece KADA-3". */
      target: string;
    };

export type PendingRequest = Requested & {
  id: string;
  /** Null when the request is for something new. */
  targetId: string | null;
  /** The batch it was sent in, with a new silver rate or other prices; null if it was asked for alone. */
  batchId: string | null;
  /** The requested name; for a price, the product's name. */
  name: string;
  requestedBy: { id: string; name: string };
  createdAt: Date;
  /** The item has changed since the request was made, so approving it will be refused. */
  stale: boolean;
  /** Another item of this kind already has the requested name, so approving it will be refused. */
  nameTaken: boolean;
};

export type DecideResult =
  | { ok: true; status: 'approved'; targetType: ChangeTargetType; targetId: string; version: number }
  | { ok: true; status: 'rejected' }
  | Extract<PricingResult, { ok: false }>;

/** Requests waiting for a decision, oldest first. For the Owner, and for Managers to see what is waiting. */
export async function listPendingRequests(
  viewer: Viewer,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ requests: PendingRequest[] }>> {
  if (!mayAttempt(viewer, 'pricing.edit')) return refuse('forbidden');
  return inTransaction<PricingResult<{ requests: PendingRequest[] }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'pricing.edit');
    // Every change holds this lock, so the requests and what they are compared with are read as one
    // moment.
    await takePricingLock(tx);
    const rows = await tx
      .select({
        request: changeRequests,
        requesterName: users.name,
        currentVersion: sql<number | null>`coalesce(${silverCategories.version}, ${chargeTemplates.version})`,
      })
      .from(changeRequests)
      .innerJoin(users, eq(users.id, changeRequests.requestedBy))
      .leftJoin(
        silverCategories,
        and(eq(changeRequests.targetType, 'silver_category'), eq(silverCategories.id, changeRequests.targetId)),
      )
      .leftJoin(chargeTemplates, and(eq(changeRequests.targetType, 'charge_template'), eq(chargeTemplates.id, changeRequests.targetId)))
      .where(eq(changeRequests.status, 'pending'))
      .orderBy(asc(changeRequests.createdAt), asc(changeRequests.id));
    const requests: PendingRequest[] = [];
    // Read once each, not once a request: a batch can hold hundreds, and every change waits on this lock.
    const batchRates = new Set(rows.flatMap(({ request }) => (request.targetType === 'silver_category' ? (request.batchId ?? []) : [])));
    const ratesByBatch = new Map<string | null, Map<string, number>>();
    const offers = await offerRequestStates(
      tx,
      rows.flatMap(({ request }) => {
        const handler = KINDS[request.targetType];
        return 'offer' in handler ? [{ request, type: handler.offer }] : [];
      }),
      nowOf(deps),
    );
    // The rates waiting that can still be applied, whoever asked: at most one for each category.
    const waiting = new Map(
      rows.flatMap(({ request, currentVersion }) =>
        request.targetType === 'silver_category' && request.targetId && currentVersion === request.baseVersion
          ? [[request.targetId, Number(request.after.ratePaisePerGram)] as const]
          : [],
      ),
    );
    for (const { request, requesterName, currentVersion } of rows) {
      const common = {
        id: request.id,
        targetType: request.targetType,
        targetId: request.targetId,
        batchId: request.batchId,
        requestedBy: { id: request.requestedBy, name: requesterName },
        createdAt: request.createdAt,
      };
      const handler = KINDS[request.targetType];
      if ('price' in handler) {
        let rates = ratesByBatch.get(request.batchId);
        if (!rates) ratesByBatch.set(request.batchId, (rates = await waitingRates(tx, request.batchId)));
        const listed = await priceListing(tx, request, handler.price, rates);
        const batchRate = request.batchId !== null && batchRates.has(request.batchId);
        if (!listed) continue;
        // Out of date only until the newer request for the same rate is approved.
        const later =
          listed.stale && request.batchId && !batchRate && waiting.size
            ? await priceRequestState(tx, request, handler.price, waiting)
            : null;
        requests.push({ ...common, ...listed, batchRate, ...(later && !later.stale ? { overtaken: true } : {}) } as PendingRequest);
        continue;
      }
      if ('offer' in handler) {
        const listed = offerListing(request, offers.get(request.id));
        if (listed) requests.push({ ...common, ...listed } as PendingRequest);
        continue;
      }
      const { item: kind } = handler;
      const name = String(request.after.name);
      requests.push({
        ...common,
        name,
        before: request.before ? ordered(kind, request.before) : null,
        after: ordered(kind, request.after),
        stale: request.targetId !== null && currentVersion !== request.baseVersion,
        nameTaken: await kind.nameTaken(tx, name, request.targetId),
        // The stored values of this kind of item.
      } as unknown as PendingRequest);
    }
    return { ok: true, requests };
  });
}

/**
 * The new rates still waiting with a batch that can still be applied. Its prices are listed as they
 * would be judged once `decideBatch` has applied them; judged at the saved rate, every one would look
 * out of date.
 */
async function waitingRates(tx: AuditTransaction, batchId: string | null): Promise<Map<string, number>> {
  const rates = new Map<string, number>();
  if (!batchId) return rates;
  const requests = await tx
    .select({ id: changeRequests.targetId, baseVersion: changeRequests.baseVersion, after: changeRequests.after, version: silverCategories.version })
    .from(changeRequests)
    .innerJoin(silverCategories, eq(silverCategories.id, changeRequests.targetId))
    .where(
      and(eq(changeRequests.batchId, batchId), eq(changeRequests.status, 'pending'), eq(changeRequests.targetType, 'silver_category')),
    );
  for (const { id, baseVersion, after, version } of requests) {
    if (version === baseVersion) rates.set(id!, Number(after.ratePaisePerGram));
  }
  return rates;
}

/** A price request as listed, or null if its size or piece no longer exists. */
async function priceListing(
  tx: AuditTransaction,
  request: typeof changeRequests.$inferSelect,
  type: PriceTargetType,
  rates: Map<string, number>,
) {
  const state = await priceRequestState(tx, request, type, rates);
  if (!state) return null;
  const { loaded, stale } = state;
  const after = requestedPrice(request.after);
  if (!after) console.error('pricing admin: a price request cannot be read', request.id);
  // The same pieces `applyPrice` prices with a size price.
  const waitingPieces =
    givesSizePriceToPieces(type, loaded.product)
      ? await tx.$count(catalogPieces, takesSizePrice(tx, loaded.id))
      : 0;
  return {
    name: loaded.product.name,
    product: { id: loaded.product.id, code: loaded.product.code },
    target: loaded.label,
    before: readSavedPrice(request.before),
    after,
    waitingPieces,
    stale,
    nameTaken: false,
  };
}

/** An offer request as listed, or null if its product, size or piece no longer exists. */
function offerListing(request: typeof changeRequests.$inferSelect, state: OfferRequestState | undefined) {
  if (!state) return null;
  const { loaded, stale, readable } = state;
  if (!readable) console.error('pricing admin: an offer request cannot be read', request.id);
  return {
    name: loaded.product.name,
    product: { id: loaded.product.id, code: loaded.product.code },
    target: loaded.label,
    before: previousOffer(request.before),
    after: readable ? state.offer : null,
    removes: readable && requestedOffer(request.after) === null,
    normal: loaded.price,
    stale,
    nameTaken: false,
  };
}

const nowOf = (deps: PricingDeps) => (deps.now ?? (() => new Date()))();

type AnyItemKind = ItemKind<Record<string, unknown> & { name: string }>;
type RequestKind = { item: AnyItemKind } | { price: PriceTargetType } | { offer: OfferTargetType };

// Every target type must say how it is listed and decided, so a new one cannot be left out unseen.
const KINDS: Record<ChangeTargetType, RequestKind> = {
  silver_category: { item: categoryKind },
  charge_template: { item: templateKind },
  size_price: { price: 'size' },
  piece_price: { price: 'piece' },
  product_offer: { offer: 'product' },
  size_offer: { offer: 'size' },
  piece_offer: { offer: 'piece' },
};

/** Stored values in their usual field order; shown as stored if they no longer pass the checks. */
function ordered(kind: AnyItemKind, stored: Record<string, unknown>) {
  const parsed = kind.parse(stored);
  return parsed.ok ? parsed.values : stored;
}

/** Trimmed; empty means no note. Null result: not acceptable. */
export function checkNote(note: unknown): { note: string | null } | null {
  if (note === undefined || note === null) return { note: null };
  if (typeof note !== 'string') return null;
  const text = note.trim();
  // Line breaks and tabs are fine in a note; other control characters are not.
  if (text.length > MAX_NOTE_LENGTH || !PLAIN_TEXT.test(text.replace(/[\n\r\t]/g, ' '))) return null;
  return { note: text || null };
}

/** The Owner approves or rejects a pending request, with an optional note. */
export async function decideRequest(
  viewer: Viewer,
  requestId: string,
  decision: Decision,
  note?: string,
  deps: PricingDeps = defaultDeps(),
): Promise<DecideResult> {
  if (!mayAttempt(viewer, 'pricing.approve')) return refuse('forbidden');
  if (!isId(requestId)) return refuse('not_found');
  if (decision !== 'approve' && decision !== 'reject') return refuse('invalid_decision');
  const checked = checkNote(note);
  if (!checked) return refuse('invalid_note');

  return inTransaction<DecideResult>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'pricing.approve');
    await takePricingLock(tx);
    return decideOne(tx, actor.id, requestId, decision, checked.note, nowOf(deps), true, true);
  });
}

const MAX_BATCH = 200;

/** What a skipped request is called: the product and size or piece for a price or an offer, else its name. */
export async function requestName(tx: AuditTransaction, request: typeof changeRequests.$inferSelect): Promise<string> {
  const handler = KINDS[request.targetType];
  if ('price' in handler && request.targetId) {
    const loaded = await findTarget(tx, { type: handler.price, id: request.targetId });
    if (loaded) return `${loaded.product.name}, ${loaded.label}`;
  }
  if ('offer' in handler && request.targetId) {
    const named = await offerTargetName(tx, handler.offer, request.targetId);
    if (named) return `${named} (offer)`;
  }
  const { name } = request.after as { name?: unknown };
  return typeof name === 'string' ? name : 'A request';
}

/** Whether every one of these requests is a price or an offer of one and the same product. */
export async function forOneProduct(tx: AuditTransaction, ids: string[]): Promise<boolean> {
  const sizeProduct = sql`(select ${catalogProductSizes.productId} from ${catalogProductSizes} where ${catalogProductSizes.id} = ${changeRequests.targetId})`;
  const pieceProduct = sql`(select ${catalogPieces.productId} from ${catalogPieces} where ${catalogPieces.id} = ${changeRequests.targetId})`;
  const found = await tx
    .select({
      id: changeRequests.id,
      // Null for a request that is not about a product.
      productId: sql<string | null>`case
        when ${changeRequests.targetType} = 'product_offer' then ${changeRequests.targetId}
        when ${changeRequests.targetType} in ('size_price', 'size_offer') then ${sizeProduct}
        when ${changeRequests.targetType} in ('piece_price', 'piece_offer') then ${pieceProduct}
      end`,
    })
    .from(changeRequests)
    .where(inArray(changeRequests.id, ids.filter(isId)));
  const byId = new Map(found.map((one) => [one.id, one.productId]));
  const products = new Set(ids.map((id) => byId.get(id.toLowerCase()) ?? null));
  return products.size === 1 && !products.has(null);
}

/**
 * The Owner approves or rejects several requests (prices or any other kind) at once. Each is checked
 * and decided on its own, in its own savepoint: one that is unknown, already decided or out of date is
 * skipped with its message, and the rest go ahead. At most 200.
 */
export async function decideRequests(
  viewer: Viewer,
  requestIds: string[],
  decision: Decision,
  note?: string,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ done: number; skipped: { id: string; name: string; message: string }[] }>> {
  type Decided = PricingResult<{ done: number; skipped: { id: string; name: string; message: string }[] }>;
  if (!mayAttempt(viewer, 'pricing.approve')) return refuse('forbidden');
  if (!Array.isArray(requestIds) || requestIds.length < 1 || requestIds.length > MAX_BATCH) return refuse('invalid_details');
  if (decision !== 'approve' && decision !== 'reject') return refuse('invalid_decision');
  const checked = checkNote(note);
  if (!checked) return refuse('invalid_note');
  const ids = [...new Set(requestIds.map(String))];

  return inTransaction<Decided>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'pricing.approve');
    await takePricingLock(tx);
    const skipped: { id: string; name: string; message: string }[] = [];
    let done = 0;
    // A price review arrives as requests for many products; see `touchProduct`.
    const touches = await forOneProduct(tx, ids);
    for (const id of ids) {
      const [request] = isId(id) ? await tx.select().from(changeRequests).where(eq(changeRequests.id, id)) : [];
      const name = request ? await requestName(tx, request) : 'A request that no longer exists';
      try {
        // A refusal undoes only this request.
        await tx.transaction((savepoint) => decideOne(savepoint, actor.id, id, decision, checked.note, nowOf(deps), touches, true));
        done += 1;
      } catch (error) {
        if (!(error instanceof Refused)) throw error;
        skipped.push({ id, name, message: error.refusal.message });
      }
    }
    return { ok: true, done, skipped };
  });
}

const DECIDE_TOGETHER = 'Approve these together: they use a new silver rate.';
const RATE_HAS_PRICES = 'Decide this rate together with its prices: they are waiting with it.';

/**
 * Stops a request of a batch that may not be decided by itself: the batch's rate while prices wait
 * with it (they would be left without it), and, to approve, a price while the rate waits (it would be
 * judged against the old rate).
 */
async function checkAlone(tx: AuditTransaction, request: typeof changeRequests.$inferSelect, decision: Decision) {
  if (!request.batchId) return;
  const isRate = request.targetType === 'silver_category';
  if (!isRate && decision !== 'approve') return;
  const rateType = eq(changeRequests.targetType, 'silver_category');
  const [other] = await tx
    .select({ id: changeRequests.id })
    .from(changeRequests)
    .where(
      and(eq(changeRequests.batchId, request.batchId), eq(changeRequests.status, 'pending'), isRate ? not(rateType) : rateType),
    )
    .limit(1);
  if (other) stop('invalid_decision', isRate ? RATE_HAS_PRICES : DECIDE_TOGETHER);
}

/** Decides one request inside a transaction that holds the pricing lock. Refusals are thrown. */
export async function decideOne(
  tx: AuditTransaction,
  actorId: string,
  requestId: string,
  decision: Decision,
  note: string | null,
  at: Date,
  /** Record the approver on the product of an approved price or offer. */
  touches: boolean,
  /** Decided on its own, not with the rest of its batch (`decideBatch`). */
  alone: boolean,
): Promise<Extract<DecideResult, { ok: true }>> {
  if (!isId(requestId)) stop('not_found');
  const [request] = await tx.select().from(changeRequests).where(eq(changeRequests.id, requestId));
  if (!request) stop('not_found');
  const { targetType } = request;
  if (request.status === 'superseded') stop('superseded');
  if (request.status !== 'pending') stop('already_decided');
  if (alone) await checkAlone(tx, request, decision);

  /** Marks the request decided; only one decision can ever succeed. */
  const claim = async (status: 'approved' | 'rejected') => {
    const claimed = await tx
      .update(changeRequests)
      .set({ status, decidedBy: actorId, decidedAt: sql`now()`, note })
      .where(and(eq(changeRequests.id, request.id), eq(changeRequests.status, 'pending')))
      .returning({ id: changeRequests.id });
    if (claimed.length === 0) stop('already_decided');
  };
  const audit = (action: 'change_request.approved' | 'change_request.rejected', itemId: string | null) =>
    recordAudit(tx, {
      userId: actorId,
      action,
      entityType: 'change_request',
      entityId: request.id,
      details: { targetType: request.targetType, itemId, requestedBy: request.requestedBy, note },
    });

  if (decision === 'reject') {
    await claim('rejected');
    await audit('change_request.rejected', request.targetId);
    return { ok: true, status: 'rejected' };
  }

  const handler = KINDS[targetType];
  if ('price' in handler) {
    const state = await priceRequestState(tx, request, handler.price);
    if (!state) stop('not_found');
    if (priceRequestClosed(state.loaded.product)) stop('archived');
    if (state.stale || !state.price) stop('stale', STALE_PRICE_MESSAGE);
    await claim('approved');
    const version = await applyPrice(tx, state.loaded, state.price, actorId, {
      requestId: request.id,
      requestedBy: request.requestedBy,
    });
    if (touches) await touchProduct(tx, state.loaded.product.id, actorId);
    await audit('change_request.approved', state.loaded.id);
    return { ok: true, status: 'approved', targetType, targetId: state.loaded.id, version };
  }
  if ('offer' in handler) {
    const state = await offerRequestState(tx, request, handler.offer, at);
    if (!state) stop('not_found');
    // Every rule is checked again as of now, not as of the day it was asked for.
    if (state.refusal) stop(state.refusal.reason, state.refusal.message);
    await claim('approved');
    const version = await applyOffer(tx, state.loaded, state.current, state.offer, actorId, {
      requestId: request.id,
      requestedBy: request.requestedBy,
    });
    if (touches) await touchProduct(tx, state.loaded.product.id, actorId);
    await audit('change_request.approved', state.loaded.id);
    return { ok: true, status: 'approved', targetType, targetId: state.loaded.id, version };
  }
  // The values are checked again before they are applied.
  const kind = handler.item;
  const parsed = kind.parse(request.after);
  if (!parsed.ok) throw new Refused(parsed);
  const current = request.targetId ? await kind.find(tx, request.targetId) : null;
  if (request.targetId && !current) stop('not_found');
  if (current && current.version !== request.baseVersion) stop('stale', STALE_REQUEST);
  if (await kind.nameTaken(tx, parsed.values.name, current?.id ?? null)) stop('duplicate_name');
  await claim('approved');
  const applied = await applyChange(tx, kind, current, parsed.values, actorId, {
    requestId: request.id,
    requestedBy: request.requestedBy,
  }).catch((error: unknown) => {
    // The item moved on between the check and the update.
    if (error instanceof Refused && error.refusal.reason === 'stale') stop('stale', STALE_REQUEST);
    throw error;
  });
  await audit('change_request.approved', applied.id);
  return { ok: true, status: 'approved', targetType, targetId: applied.id, version: applied.version };
}

const STALE_REQUEST =
  'This was changed after the request was made, so nothing was approved or overwritten. Reject the request and ask for the change again.';
