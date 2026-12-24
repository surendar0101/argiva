import { changeRequests, getDb, users, type ChangeTargetType, type ChangeValues } from '@argiva/db';
import { can, canonical, changeMode, type AdminAction } from '@argiva/domain';
import { and, eq, isNull, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { SAMPLE_RATE_PAISE_PER_GRAM } from '../../lib/pricing-limits';
import { checkCalculable } from '../../lib/product-charges';
import {
  OTHERS_REQUEST_WAITING,
  refusalFor,
  refuse,
  type PricingRefusal,
  type PricingRefusalReason,
  type PricingResult,
} from '../../lib/refusal-messages';
import { activeSchema, label, lineSchema, linesSchema, nameSchema, VALUE_MESSAGE } from '../../lib/value-schemas';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditAction, type AuditTransaction } from './audit';

/**
 * What categories, charge templates, settings and approval requests share: refusals, the check of
 * who is acting, the transaction every change runs in, the rules for names and charge lines, and
 * the save that either applies a change (Owner) or asks for it (Manager).
 *
 * Locking, in this order in every pricing change:
 * 1. the acting person's `users` row (`for share`), so a role change or deactivation in progress
 *    finishes first, and cannot start until this change is done;
 * 2. for the photo upload actions only, the person's `sessions` row (`for share`), so a sign-out or
 *    session expiry in progress finishes first (`requireLiveSession`);
 * 3. one transaction-level advisory lock for all pricing, list, product and photo changes. They therefore run one after
 *    another, which keeps names unique (ignoring capital letters), keeps one pending request per
 *    item and applies a request once. There are only a few staff, so waiting is not noticeable.
 * Nothing holding the pricing lock waits for a `users` or session row it has not locked already, and the staff
 * changes never take the pricing lock, so the two cannot deadlock.
 * Updates also check the version in the statement itself, and the database's unique indexes are
 * still handled, in case something writes without the lock.
 */

type Database = ReturnType<typeof getDb>;

export interface PricingDeps {
  db: Database;
  /** The time dates are read against (offers); the real time unless a test says otherwise. */
  now?: () => Date;
  /** Whether this is the live site, where sample photos are not allowed; read from the setup unless a test says. */
  production?: boolean;
}

export const defaultDeps = (): PricingDeps => ({ db: getDb() });

export { checkCalculable, OTHERS_REQUEST_WAITING, refusalFor, refuse, SAMPLE_RATE_PAISE_PER_GRAM };

/** What was sent, written so that it can be compared; null when it cannot be (a BigInt, a loop). */
export function written(value: unknown): string | null {
  try {
    const text = canonical(value) as string | undefined;
    return text ?? null;
  } catch {
    return null;
  }
}
export { activeSchema, label, lineSchema, linesSchema, nameSchema, VALUE_MESSAGE };
export type { PricingRefusal, PricingRefusalReason, PricingResult };

export type SaveResult =
  | { ok: true; status: 'applied'; id: string; version: number }
  | { ok: true; status: 'requested'; requestId: string }
  /** A Manager saved the item as it is now, so their own request that was waiting for it is taken back. */
  | { ok: true; status: 'withdrawn'; requestId: string }
  | PricingRefusal;

/** Thrown inside a transaction so that everything it wrote is undone and the caller gets the refusal. */
export class Refused extends Error {
  constructor(readonly refusal: PricingRefusal) {
    super(refusal.reason);
  }
}

export function stop(reason: PricingRefusalReason, message?: string): never {
  throw new Refused(refuse(reason, message));
}

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId = (value: unknown): value is string => typeof value === 'string' && UUID_SHAPE.test(value);

/** A first check on the viewer object, before any database work. The database check follows. */
export const mayAttempt = (viewer: Viewer, action: AdminAction) => can(viewer.role, action) && isId(viewer.id);

/** Whether the stored person may do this now. */
export const mayAct = (
  actor: { role: string; active: boolean; mustChangePassword: boolean } | undefined,
  action: AdminAction,
): boolean => !!actor && actor.active === true && !actor.mustChangePassword && can(actor.role, action);

/**
 * The database, not the viewer object, decides: the person must still exist, be active, have no
 * password change waiting, and their current role must allow the action. Locks their row.
 */
export async function requireActor(tx: AuditTransaction, viewer: Viewer, action: AdminAction) {
  const [actor] = await tx
    .select({ id: users.id, role: users.role, active: users.active, mustChangePassword: users.mustChangePassword })
    .from(users)
    .where(eq(users.id, viewer.id))
    .for('share');
  if (!mayAct(actor, action)) stop('forbidden');
  return actor!;
}

/** See the locking note at the top. Always taken after requireActor. */
export async function takePricingLock(tx: AuditTransaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('argiva.pricing'))`);
}

/** The unique indexes a person can run into, and what to tell them. */
const UNIQUE_CONSTRAINTS: ReadonlyMap<string, PricingRefusalReason> = new Map<string, PricingRefusalReason>([
  ['silver_categories_name_unique', 'duplicate_name'],
  ['charge_templates_name_unique', 'duplicate_name'],
  ['size_lists_name_unique', 'duplicate_name'],
  ['occasions_name_unique', 'duplicate_name'],
  ['styles_name_unique', 'duplicate_name'],
  ['size_values_list_label_unique', 'duplicate_label'],
  ['catalog_products_code_unique', 'duplicate_code'],
  ['catalog_pieces_code_unique', 'duplicate_piece_code'],
]);
const PENDING_CONSTRAINT = 'change_requests_pending_target_unique';
const ATTEMPTS = 3;

/** The Postgres error code and constraint, wherever the database layers have wrapped them. */
export function databaseProblem(error: unknown): { code?: string; constraint?: string } {
  for (let current = error, depth = 0; current && depth < 5; depth += 1) {
    const { code, constraint_name: constraint, cause } = current as { code?: unknown; constraint_name?: unknown; cause?: unknown };
    if (typeof code === 'string') return { code, ...(typeof constraint === 'string' ? { constraint } : {}) };
    current = cause;
  }
  return {};
}

/**
 * Runs one pricing transaction and never lets a database error reach the caller. A request that
 * collides with another pending request for the same item is tried again, so that it replaces it.
 */
export async function inTransaction<T>(deps: PricingDeps, work: (tx: AuditTransaction) => Promise<T>): Promise<T | PricingRefusal> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await deps.db.transaction(work);
    } catch (error) {
      if (error instanceof Refused) return error.refusal;
      const { code, constraint } = databaseProblem(error);
      const taken = code === '23505' && constraint ? UNIQUE_CONSTRAINTS.get(constraint) : undefined;
      if (taken) return refuse(taken);
      // 40001 and 40P01: the database asks for the transaction to be run again.
      const collision = (code === '23505' && constraint === PENDING_CONSTRAINT) || code === '40001' || code === '40P01';
      if (collision && attempt < ATTEMPTS) continue;
      // Only a short code or error name: messages can hold values and addresses.
      console.error('pricing admin: the transaction failed', code ?? (error instanceof Error ? error.name : 'unknown'));
      return refuse(collision ? 'busy' : 'unavailable');
    }
  }
}

/** Names are compared ignoring capital letters and surrounding spaces. */
export const sameName = (column: AnyColumn, name: string): SQL => sql`lower(btrim(${column})) = lower(${name})`;

/** One kind of item that an Owner changes and a Manager asks to change. */
export interface ItemKind<V extends ChangeValues & { name: string }> {
  targetType: ChangeTargetType;
  savedAction: AuditAction;
  /** Checks and tidies the values, keeping only the known ones, always in the same order. */
  parse(input: unknown): { ok: true; values: V } | PricingRefusal;
  find(tx: AuditTransaction, id: string): Promise<{ id: string; version: number; values: V } | null>;
  nameTaken(tx: AuditTransaction, name: string, exceptId: string | null): Promise<boolean>;
  insert(tx: AuditTransaction, values: V, actorId: string): Promise<{ id: string; version: number }>;
  /** Null when the item is no longer at `current.version`. */
  update(
    tx: AuditTransaction,
    current: { id: string; version: number; values: V },
    values: V,
    actorId: string,
  ): Promise<{ version: number } | null>;
}

export type CurrentItem<V extends ChangeValues & { name: string }> = Awaited<ReturnType<ItemKind<V>['find']>>;

/** Creates or updates the item and audits it, inside the caller's transaction. */
export async function applyChange<V extends ChangeValues & { name: string }>(
  tx: AuditTransaction,
  kind: ItemKind<V>,
  current: CurrentItem<V>,
  values: V,
  actorId: string,
  request?: { requestId: string; requestedBy: string },
): Promise<{ id: string; version: number }> {
  let applied: { id: string; version: number };
  if (current) {
    const updated = await kind.update(tx, current, values, actorId);
    if (!updated) stop('stale');
    applied = { id: current.id, version: updated.version };
  } else {
    applied = await kind.insert(tx, values, actorId);
  }
  await recordAudit(tx, {
    userId: actorId,
    action: kind.savedAction,
    entityType: kind.targetType,
    entityId: applied.id,
    details: {
      created: !current,
      version: applied.version,
      from: current ? JSON.stringify(current.values) : null,
      to: JSON.stringify(values),
      ...request,
    },
  });
  return applied;
}

/** The waiting requests for an existing item, or, with `itemId` null, for something new with this name. */
function waitingFor(targetType: ChangeTargetType, itemId: string | null, name: string) {
  const same = itemId
    ? eq(changeRequests.targetId, itemId)
    : and(isNull(changeRequests.targetId), sql`lower(btrim(${changeRequests.after} ->> 'name')) = lower(${name})`);
  return and(eq(changeRequests.targetType, targetType), same, eq(changeRequests.status, 'pending'));
}

/**
 * Marks the waiting requests a newer save takes the place of: those for the same existing item,
 * or, for something new (`itemId` null), those for something new with the same name. With
 * `askedBy`, only that person's own.
 */
async function supersede(
  tx: AuditTransaction,
  targetType: ChangeTargetType,
  itemId: string | null,
  name: string,
  askedBy?: string,
): Promise<string[]> {
  const rows = await tx
    .update(changeRequests)
    .set({ status: 'superseded', decidedAt: sql`now()` })
    .where(and(waitingFor(targetType, itemId, name), askedBy ? eq(changeRequests.requestedBy, askedBy) : undefined))
    .returning({ id: changeRequests.id });
  return rows.map((row) => row.id);
}

/** `replacedBy` is null when the request was withdrawn without a new one. */
export async function auditSuperseded(
  tx: AuditTransaction,
  ids: string[],
  actorId: string,
  details: { replacedBy: string | null; targetType: ChangeTargetType; itemId: string | null },
): Promise<void> {
  for (const id of ids) {
    await recordAudit(tx, {
      userId: actorId,
      action: 'change_request.superseded',
      entityType: 'change_request',
      entityId: id,
      details,
    });
  }
}

/**
 * A Manager saving what is already in use takes back their own waiting request for the item, and
 * nobody else's: a colleague's request must not vanish without their knowing. Refused as nothing
 * changed when they have none waiting.
 */
export async function withdrawOwnRequest(
  tx: AuditTransaction,
  targetType: ChangeTargetType,
  itemId: string,
  actorId: string,
): Promise<Extract<SaveResult, { ok: true; status: 'withdrawn' }>> {
  const withdrawn = await tx
    .update(changeRequests)
    .set({ status: 'superseded', decidedAt: sql`now()` })
    .where(
      and(
        eq(changeRequests.targetType, targetType),
        eq(changeRequests.targetId, itemId),
        eq(changeRequests.status, 'pending'),
        eq(changeRequests.requestedBy, actorId),
      ),
    )
    .returning({ id: changeRequests.id });
  const [requestId] = withdrawn.map((row) => row.id);
  if (!requestId) {
    const [other] = await tx
      .select({ id: changeRequests.id })
      .from(changeRequests)
      .where(and(eq(changeRequests.targetType, targetType), eq(changeRequests.targetId, itemId), eq(changeRequests.status, 'pending')))
      .limit(1);
    stop('nothing_changed', other ? OTHERS_REQUEST_WAITING : undefined);
  }
  await auditSuperseded(tx, [requestId], actorId, { replacedBy: null, targetType, itemId });
  return { ok: true, status: 'withdrawn', requestId };
}

/** Replaces any waiting request for the same item (or new name), then records the new one. */
async function requestChange<V extends ChangeValues & { name: string }>(
  tx: AuditTransaction,
  kind: ItemKind<V>,
  current: CurrentItem<V>,
  values: V,
  actorId: string,
): Promise<string> {
  const itemId = current?.id ?? null;
  const replaced = await supersede(tx, kind.targetType, itemId, values.name);
  const [request] = await tx
    .insert(changeRequests)
    .values({
      targetType: kind.targetType,
      targetId: itemId,
      baseVersion: current?.version ?? 0,
      before: current?.values ?? null,
      after: values,
      requestedBy: actorId,
    })
    .returning({ id: changeRequests.id });
  const requestId = request!.id;
  await auditSuperseded(tx, replaced, actorId, { replacedBy: requestId, targetType: kind.targetType, itemId });
  await recordAudit(tx, {
    userId: actorId,
    action: 'change_request.created',
    entityType: 'change_request',
    entityId: requestId,
    details: {
      targetType: kind.targetType,
      itemId,
      baseVersion: current?.version ?? 0,
      from: current ? JSON.stringify(current.values) : null,
      to: JSON.stringify(values),
    },
  });
  return requestId;
}

const targetSchema = z.object({
  id: z.unknown().optional(),
  expectedVersion: z.unknown().optional(),
});

/**
 * Saves a category or template: applied at once for an Owner, recorded as a request for a Manager.
 * With an `id`, `expectedVersion` must be the version the person was looking at.
 */
export async function saveItem<V extends ChangeValues & { name: string }>(
  kind: ItemKind<V>,
  viewer: Viewer,
  input: unknown,
  deps: PricingDeps,
): Promise<SaveResult> {
  if (!mayAttempt(viewer, 'pricing.edit')) return refuse('forbidden');
  const target = targetSchema.safeParse(input);
  if (!target.success) return refuse('invalid_details');
  const parsed = kind.parse(input);
  if (!parsed.ok) return parsed;
  const { values } = parsed;
  const { id, expectedVersion } = target.data;
  if (id !== undefined) {
    if (!isId(id)) return refuse('not_found');
    if (!Number.isSafeInteger(expectedVersion)) return refuse('invalid_details');
  }

  return inTransaction<SaveResult>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'pricing.edit');
    // The current role decides whether this is a change or a request.
    const mode = changeMode(actor.role);
    if (mode === 'none') stop('forbidden');
    await takePricingLock(tx);
    const current = id === undefined ? null : await kind.find(tx, id);
    if (id !== undefined && !current) stop('not_found');
    if (current && current.version !== expectedVersion) stop('stale');
    // Both sides come from `parse`, so their fields are in the same order.
    if (current && JSON.stringify(current.values) === JSON.stringify(values)) {
      if (mode !== 'request') stop('nothing_changed');
      // A Manager putting things back to how they are takes back the change they asked for, and
      // nobody else's: a colleague's request must not vanish without their knowing.
      const withdrawn = await supersede(tx, kind.targetType, current.id, values.name, actor.id);
      const [requestId] = withdrawn;
      if (!requestId) {
        const [other] = await tx
          .select({ id: changeRequests.id })
          .from(changeRequests)
          .where(waitingFor(kind.targetType, current.id, values.name))
          .limit(1);
        stop('nothing_changed', other ? OTHERS_REQUEST_WAITING : undefined);
      }
      await auditSuperseded(tx, withdrawn, actor.id, { replacedBy: null, targetType: kind.targetType, itemId: current.id });
      return { ok: true, status: 'withdrawn', requestId };
    }
    if (await kind.nameTaken(tx, values.name, current?.id ?? null)) stop('duplicate_name');
    if (mode === 'apply') {
      return { ok: true, status: 'applied', ...(await applyChange(tx, kind, current, values, actor.id)) };
    }
    return { ok: true, status: 'requested', requestId: await requestChange(tx, kind, current, values, actor.id) };
  });
}
