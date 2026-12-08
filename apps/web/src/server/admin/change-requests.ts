import { catalogPieces, changeRequests, chargeTemplates, silverCategories, users, type ChangeTargetType } from '@argiva/db';
import { givesSizePriceToPieces, type SavedPrice } from '@argiva/domain';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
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
import type { PriceTargetType } from './price-target';
import { applyPrice, priceRequestState } from './prices';
import { readSavedPrice, requestedPrice } from './saved-price';
import { templateKind, type TemplateDraft } from './templates';

/**
 * Changes a Manager has asked for: categories, charge templates, and size and piece prices. Only an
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
    };

export type PendingRequest = Requested & {
  id: string;
  /** Null when the request is for something new. */
  targetId: string | null;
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
    for (const { request, requesterName, currentVersion } of rows) {
      const common = {
        id: request.id,
        targetType: request.targetType,
        targetId: request.targetId,
        requestedBy: { id: request.requestedBy, name: requesterName },
        createdAt: request.createdAt,
      };
      const handler = KINDS[request.targetType];
      if ('price' in handler) {
        const listed = await priceListing(tx, request, handler.price);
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

/** A price request as listed, or null if its size or piece no longer exists. */
async function priceListing(tx: AuditTransaction, request: typeof changeRequests.$inferSelect, type: PriceTargetType) {
  const state = await priceRequestState(tx, request, type);
  if (!state) return null;
  const { loaded, stale } = state;
  const after = requestedPrice(request.after);
  if (!after) console.error('pricing admin: a price request cannot be read', request.id);
  // The same pieces `applyPrice` prices with a size price.
  const waitingPieces =
    givesSizePriceToPieces(type, loaded.product)
      ? await tx.$count(
          catalogPieces,
          and(eq(catalogPieces.sizeId, loaded.id), eq(catalogPieces.state, 'waiting_price'), isNull(catalogPieces.priceInput)),
        )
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

type AnyItemKind = ItemKind<Record<string, unknown> & { name: string }>;
type RequestKind = { item: AnyItemKind } | { price: PriceTargetType };

// Every target type must say how it is listed and decided, so a new one cannot be left out unseen.
const KINDS: Record<ChangeTargetType, RequestKind> = {
  silver_category: { item: categoryKind },
  charge_template: { item: templateKind },
  size_price: { price: 'size' },
  piece_price: { price: 'piece' },
};

/** Stored values in their usual field order; shown as stored if they no longer pass the checks. */
function ordered(kind: AnyItemKind, stored: Record<string, unknown>) {
  const parsed = kind.parse(stored);
  return parsed.ok ? parsed.values : stored;
}

/** Trimmed; empty means no note. Null result: not acceptable. */
function checkNote(note: unknown): { note: string | null } | null {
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
    const [request] = await tx.select().from(changeRequests).where(eq(changeRequests.id, requestId));
    if (!request) stop('not_found');
    const { targetType } = request;
    if (request.status === 'superseded') stop('superseded');
    if (request.status !== 'pending') stop('already_decided');

    /** Marks the request decided; only one decision can ever succeed. */
    const claim = async (status: 'approved' | 'rejected') => {
      const claimed = await tx
        .update(changeRequests)
        .set({ status, decidedBy: actor.id, decidedAt: sql`now()`, note: checked.note })
        .where(and(eq(changeRequests.id, request.id), eq(changeRequests.status, 'pending')))
        .returning({ id: changeRequests.id });
      if (claimed.length === 0) stop('already_decided');
    };
    const audit = (action: 'change_request.approved' | 'change_request.rejected', itemId: string | null) =>
      recordAudit(tx, {
        userId: actor.id,
        action,
        entityType: 'change_request',
        entityId: request.id,
        details: { targetType: request.targetType, itemId, requestedBy: request.requestedBy, note: checked.note },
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
      if (state.loaded.product.state === 'archived') stop('archived');
      if (state.stale || !state.price) stop('stale', STALE_PRICE_MESSAGE);
      await claim('approved');
      const version = await applyPrice(tx, state.loaded, state.price, actor.id, {
        requestId: request.id,
        requestedBy: request.requestedBy,
      });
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
    const applied = await applyChange(tx, kind, current, parsed.values, actor.id, {
      requestId: request.id,
      requestedBy: request.requestedBy,
    }).catch((error: unknown) => {
      // The item moved on between the check and the update.
      if (error instanceof Refused && error.refusal.reason === 'stale') stop('stale', STALE_REQUEST);
      throw error;
    });
    await audit('change_request.approved', applied.id);
    return { ok: true, status: 'approved', targetType, targetId: applied.id, version: applied.version };
  });
}

const STALE_REQUEST =
  'This was changed after the request was made, so nothing was approved or overwritten. Reject the request and ask for the change again.';
