import { changeRequests, getDb, users, type ChangeTargetType, type ChangeValues } from '@argiva/db';
import { can, changeMode, type AdminAction } from '@argiva/domain';
import { calculatePrice, type ChargeLine } from '@argiva/pricing';
import { and, eq, isNull, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import {
  HAS_LETTER_OR_NUMBER,
  MAX_AMOUNT_PAISE,
  MAX_LINE_NAME_LENGTH,
  MAX_LINES,
  MAX_NAME_LENGTH,
  MAX_PERCENT_BASIS_POINTS,
  PLAIN_TEXT,
} from '../../lib/pricing-limits';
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
 * 2. one transaction-level advisory lock for all pricing changes. They therefore run one after
 *    another, which keeps names unique (ignoring capital letters), keeps one pending request per
 *    item and applies a request once. There are only a few staff, so waiting is not noticeable.
 * Nothing holding the pricing lock waits for a `users` row it has not locked already, and the staff
 * changes never take the pricing lock, so the two cannot deadlock.
 * Updates also check the version in the statement itself, and the database's unique indexes are
 * still handled, in case something writes without the lock.
 */

type Database = ReturnType<typeof getDb>;

export interface PricingDeps {
  db: Database;
}

export const defaultDeps = (): PricingDeps => ({ db: getDb() });

const MESSAGES = {
  forbidden: 'You do not have permission to do this.',
  invalid_details: 'Some details are missing. Reload the page and try again.',
  invalid_name: 'Enter a name of up to 80 characters, with at least one letter or number.',
  duplicate_name: 'This name is already used. Choose a different name.',
  invalid_rate: 'Enter a silver rate per gram that is more than zero and not too large.',
  invalid_purity: 'Choose a purity from the list.',
  invalid_finish: 'Choose a finish from the list.',
  invalid_lines: 'Check the charges.',
  invalid_status: 'Choose whether this is active or deactivated.',
  invalid_rounding: 'Choose a rounding step and direction from the list.',
  invalid_gst: 'Choose whether GST is on or off.',
  invalid_gst_rate: 'Enter a GST rate from 0% to 40%.',
  invalid_gst_number: 'Enter a GST number of up to 20 characters.',
  gst_number_required: 'Enter your GST number before switching GST on.',
  invalid_note: 'Keep the note to 500 characters of ordinary text.',
  invalid_decision: 'Choose to approve or reject.',
  not_found: 'This could not be found. Reload the page and try again.',
  stale: 'This was changed after you opened it. Nothing was saved. Reload the page and try again.',
  nothing_changed: 'Nothing has changed, so there is nothing to save.',
  already_decided: 'This request has already been approved or rejected.',
  superseded: 'This request was replaced or withdrawn by a newer change. Reload the page to see what is waiting now.',
  busy: 'Someone else changed this at the same moment. Please try again.',
  unavailable: 'Something went wrong and nothing was saved. Please try again.',
} as const;

/** Said with `nothing_changed` when the request still waiting for the item is someone else's. */
const OTHERS_REQUEST_WAITING = `${MESSAGES.nothing_changed} Another request for this is still waiting for the Owner.`;

export type PricingRefusalReason = keyof typeof MESSAGES;
export type PricingRefusal = { ok: false; reason: PricingRefusalReason; message: string };
export type PricingResult<T extends object = object> = ({ ok: true } & T) | PricingRefusal;
export type SaveResult =
  | { ok: true; status: 'applied'; id: string; version: number }
  | { ok: true; status: 'requested'; requestId: string }
  /** A Manager saved the item as it is now, so their own request that was waiting for it is taken back. */
  | { ok: true; status: 'withdrawn'; requestId: string }
  | PricingRefusal;

export const refuse = (reason: PricingRefusalReason, message: string = MESSAGES[reason]): PricingRefusal => ({
  ok: false,
  reason,
  message,
});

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
  if (!actor || actor.active !== true || actor.mustChangePassword || !can(actor.role, action)) stop('forbidden');
  return actor;
}

/** See the locking note at the top. Always taken after requireActor. */
export async function takePricingLock(tx: AuditTransaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('argiva.pricing'))`);
}

const NAME_CONSTRAINTS: ReadonlySet<string> = new Set(['silver_categories_name_unique', 'charge_templates_name_unique']);
const PENDING_CONSTRAINT = 'change_requests_pending_target_unique';
const ATTEMPTS = 3;

/** The Postgres error code and constraint, wherever the database layers have wrapped them. */
function databaseProblem(error: unknown): { code?: string; constraint?: string } {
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
      if (code === '23505' && constraint && NAME_CONSTRAINTS.has(constraint)) return refuse('duplicate_name');
      // 40001 and 40P01: the database asks for the transaction to be run again.
      const collision = (code === '23505' && constraint === PENDING_CONSTRAINT) || code === '40001' || code === '40P01';
      if (collision && attempt < ATTEMPTS) continue;
      // Only a short code or error name: messages can hold values and addresses.
      console.error('pricing admin: the transaction failed', code ?? (error instanceof Error ? error.name : 'unknown'));
      return refuse(collision ? 'busy' : 'unavailable');
    }
  }
}

/** Text kept as typed apart from surrounding spaces, in one Unicode form so equal names compare equal. */
const label = (max: number, message: string) =>
  z
    .string(message)
    .transform((text) => text.normalize('NFC').trim())
    .pipe(z.string().min(1, message).max(max, message).regex(PLAIN_TEXT, message).regex(HAS_LETTER_OR_NUMBER, message));

/** The weight (100 g) used to check that the charges can be worked out. */
const SAMPLE_WEIGHT_CENTIGRAMS = 10_000;
/** The rate used to check a template, which has no rate of its own. */
export const SAMPLE_RATE_PAISE_PER_GRAM = 10_000;

export const nameSchema = label(MAX_NAME_LENGTH, MESSAGES.invalid_name);

const VALUE_MESSAGE = 'enter an amount that is zero or more and not too large.';

const lineSchema = z
  .object(
    {
      id: z.string('remove it and add it again.').regex(/^[A-Za-z0-9_-]{1,64}$/, 'remove it and add it again.'),
      name: label(MAX_LINE_NAME_LENGTH, 'enter a name of up to 60 characters.'),
      basis: z.enum(['fixed', 'per_gram', 'percent'], 'choose fixed rupees, rupees per gram or percent.'),
      value: z.number(VALUE_MESSAGE).int(VALUE_MESSAGE).min(0, VALUE_MESSAGE).max(MAX_AMOUNT_PAISE, VALUE_MESSAGE),
      percentOf: z.unknown().optional(),
      customerVisible: z.boolean('say whether customers may see it.'),
    },
    'remove it and add it again.',
  )
  .transform(({ id, name, basis, value, percentOf, customerVisible }, context): ChargeLine => {
    if (basis !== 'percent') return { id, name, basis, value, customerVisible };
    const fail = (message: string) => {
      context.addIssue({ code: 'custom', message });
      return z.NEVER;
    };
    if (percentOf !== 'silver_value' && percentOf !== 'running_total') return fail('choose what the percentage is of.');
    if (value > MAX_PERCENT_BASIS_POINTS) return fail('enter a percentage of 1000 or less.');
    return { id, name, basis, value, percentOf, customerVisible };
  });

const TOO_MANY_LINES = `Use at most ${MAX_LINES} charges.`;

export const linesSchema = z
  .array(lineSchema, MESSAGES.invalid_lines)
  .max(MAX_LINES, TOO_MANY_LINES)
  .refine((lines) => new Set(lines.map((line) => line.id)).size === lines.length, 'Two charges are the same entry. Remove one and add it again.');

export const activeSchema = z.boolean(MESSAGES.invalid_status);

/** The pricing module must be able to work out a price with these charges. */
export function checkCalculable(lines: ChargeLine[], ratePaisePerGram: number): PricingRefusal | null {
  const result = calculatePrice({
    method: 'calculator',
    weightCentigrams: SAMPLE_WEIGHT_CENTIGRAMS,
    ratePaisePerGram,
    lines,
    rounding: { stepPaise: 100, mode: 'nearest' },
    gst: { enabled: false, rateBasisPoints: 0 },
  });
  if (result.ok) return null;
  // The pricing module's own sentences speak of its inputs (the weight and rate here are only
  // samples), so the person is told what it means for the charges.
  return refuse(
    'invalid_lines',
    result.detail.includes('too large')
      ? 'Check the charges. Together they make a price too large to work out exactly. Make some charges smaller.'
      : 'Check the charges. A price cannot be worked out with them.',
  );
}

/** The first problem Zod found, as a refusal naming the field. */
export function refusalFor(error: z.ZodError, reasons: Record<string, PricingRefusalReason>): PricingRefusal {
  const issue = error.issues[0];
  const [field, index] = issue?.path ?? [];
  const reason = reasons[String(field)];
  if (!issue || !reason) return refuse('invalid_details');
  if (reason !== 'invalid_lines') return refuse(reason);
  return refuse(reason, typeof index === 'number' ? `Charge ${index + 1}: ${issue.message}` : issue.message);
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
async function auditSuperseded(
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
