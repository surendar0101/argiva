import { changeRequests, chargeTemplates, silverCategories, users, type ChangeTargetType } from '@argiva/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import { MAX_NOTE_LENGTH, PLAIN_TEXT } from '../../lib/pricing-limits';
import type { Viewer } from '../auth/guard';
import { recordAudit } from './audit';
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
import { templateKind, type TemplateDraft } from './templates';

/**
 * Changes a Manager has asked for. Only an Owner approves or rejects them. Approving applies the
 * change only if the item is still the version the Manager started from, so nothing newer is ever
 * overwritten.
 */

export type Decision = 'approve' | 'reject';

type Requested =
  | { targetType: 'silver_category'; before: CategoryDraft | null; after: CategoryDraft }
  | { targetType: 'charge_template'; before: TemplateDraft | null; after: TemplateDraft };

export type PendingRequest = Requested & {
  id: string;
  /** Null when the request is for something new. */
  targetId: string | null;
  /** The requested name. */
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
    // One statement, so a request and its item's version are read at the same moment.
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
      const kind = KINDS[request.targetType];
      const name = String(request.after.name);
      requests.push({
        id: request.id,
        targetType: request.targetType,
        targetId: request.targetId,
        name,
        before: request.before ? ordered(kind, request.before) : null,
        after: ordered(kind, request.after),
        requestedBy: { id: request.requestedBy, name: requesterName },
        createdAt: request.createdAt,
        stale: request.targetId !== null && currentVersion !== request.baseVersion,
        nameTaken: await kind.nameTaken(tx, name, request.targetId),
        // The stored values of this kind of item.
      } as unknown as PendingRequest);
    }
    return { ok: true, requests };
  });
}

const KINDS = {
  silver_category: categoryKind,
  charge_template: templateKind,
} satisfies Record<ChangeTargetType, unknown>;

/** Stored values in their usual field order; shown as stored if they no longer pass the checks. */
function ordered(kind: (typeof KINDS)[ChangeTargetType], stored: Record<string, unknown>) {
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

    // Both kinds have the same shape here; the values are checked again before they are applied.
    const kind = KINDS[request.targetType] as ItemKind<Record<string, unknown> & { name: string }>;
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
    return { ok: true, status: 'approved', targetType: request.targetType, targetId: applied.id, version: applied.version };
  });
}

const STALE_REQUEST =
  'This was changed after the request was made, so nothing was approved or overwritten. Reject the request and ask for the change again.';
