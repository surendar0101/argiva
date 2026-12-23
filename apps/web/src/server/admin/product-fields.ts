import { auditLogs, users } from '@argiva/db';
import { canonical, mayEditDetails, type ProductState } from '@argiva/domain';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { liveProductNeedsMessage } from '../../lib/refusal-messages';
import type { Viewer } from '../auth/guard';
import type { AuditTransaction } from './audit';
import { once } from './once';
import {
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
} from './pricing-shared';
import { parseDraft, type ProductDetails } from './product-draft';
import { detailsOf, findRow } from './product-reads';
import { applyDetails } from './products';

/**
 * Saving one field of a product, as a screen that saves by itself does it. The screen sends the
 * value the person started from, so two people clash only on the same field. The checks and the
 * write are `applyDetails`, the same as a full save (products.ts).
 *
 * Who changed what comes from History, never from `updated_by`: many other changes set that. History
 * may not explain a value (nothing then names a person).
 */

/** Every detail but the ones that restructure a product or set its charges; those are saved whole. */
export type ProductField = Exclude<keyof ProductDetails, 'tracking' | 'method' | 'sizeListId' | 'lineOverrides'>;

// A record, not a list, so that a new detail cannot be forgotten here.
const FIELDS: Record<ProductField, true> = {
  name: true,
  code: true,
  categoryId: true,
  silverCategoryId: true,
  purity: true,
  purityVerified: true,
  finish: true,
  description: true,
  careInstructions: true,
  returnEligibility: true,
  dimensions: true,
  shippingWeightCentigrams: true,
  packageNote: true,
  searchTitle: true,
  searchDescription: true,
  soldAsPair: true,
  lowStockLimit: true,
  occasionIds: true,
  styleIds: true,
  shownFields: true,
};
const isField = (value: unknown): value is ProductField => typeof value === 'string' && Object.hasOwn(FIELDS, value);

export interface FieldSave {
  productId: string;
  field: ProductField;
  /** The value the person started from. */
  base: unknown;
  value: unknown;
  /** New for each thing the person means to do, and the same when it is sent again (once.ts). */
  token: string;
  /**
   * The product's version that the screen shows: from the page read, then from each `saved` answer
   * (and from Publish and Unpublish). It says which changes by others the person has not seen.
   */
  seenVersion: number;
}

/** A null `by` (and `at`): History does not say who, so the screen says it was changed, by nobody named. */
export type FieldAnswer =
  | { status: 'saved'; version: number; savedAt: string; others: { field: ProductField; by: string | null; at: string }[] }
  | { status: 'conflict'; theirs: unknown; by: string | null; at: string | null }
  | { status: 'moved'; state: ProductState; by: string | null; at: string | null }
  | { status: 'refused'; message: string }
  | { status: 'signed_out' }
  | { status: 'unavailable' };

/** The order of tags and of shown charges means nothing. */
const unordered = (value: unknown): unknown => {
  if (Array.isArray(value)) return [...(value as unknown[])].sort();
  if (value && typeof value === 'object' && 'breakdownLineIds' in value) {
    return { ...value, breakdownLineIds: unordered(value.breakdownLineIds) };
  }
  return value;
};
const same = (a: unknown, b: unknown) => canonical(unordered(a)) === canonical(unordered(b));

/**
 * `raw` as it would be stored in this field: trimmed, empty text as nothing, and so on, by the same
 * rules as every save. Null when the rules refuse it.
 */
function asStored(current: ProductDetails, field: ProductField, raw: unknown) {
  const parsed = parseDraft({ ...current, [field]: raw });
  return parsed.ok ? { ok: true as const, value: parsed.details[field] } : parsed;
}

/** A product made by piece rate has no silver category, and a calculator one no purity or finish of its own. */
const UNUSED: Record<ProductDetails['method'], readonly ProductField[]> = {
  calculator: ['purity', 'purityVerified', 'finish'],
  piece_rate: ['silverCategoryId'],
};

/** The History entries of one product, in the order of the versions they made. */
function history(tx: AuditTransaction, productId: string, actions: string[], limit: number) {
  const version = sql<number>`(${auditLogs.details} ->> 'version')::int`;
  return tx
    .select({
      action: auditLogs.action,
      details: auditLogs.details,
      at: auditLogs.createdAt,
      userId: auditLogs.userId,
      by: users.name,
      version,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.userId))
    .where(and(eq(auditLogs.entityType, 'product'), eq(auditLogs.entityId, productId), inArray(auditLogs.action, actions)))
    .orderBy(desc(version))
    .limit(limit);
}
type Entry = Awaited<ReturnType<typeof history>>[number];

/** Far more saves than happen between two looks at a page. */
const LOOKED_BACK = 200;

/** The fields a `product.saved` entry changed, with what each became. A new product changed none. */
function changesOf(entry: Entry): Map<ProductField, unknown> {
  const details = entry.details as { from?: string | null; to?: string | null };
  const changes = new Map<ProductField, unknown>();
  if (!details.from || !details.to) return changes;
  const from = JSON.parse(details.from) as ProductDetails;
  const to = JSON.parse(details.to) as ProductDetails;
  for (const field of Object.keys(FIELDS) as ProductField[]) {
    if (!same(from[field], to[field])) changes.set(field, to[field]);
  }
  return changes;
}

/** Who put the field at the value stored now, or nobody when History does not show it. */
async function whoSet(tx: AuditTransaction, productId: string, field: ProductField, stored: unknown) {
  for (const entry of await history(tx, productId, ['product.saved'], LOOKED_BACK)) {
    const changes = changesOf(entry);
    if (!changes.has(field)) continue;
    // Something that is not in History has changed it since: naming this person would be wrong.
    if (!same(changes.get(field), stored)) break;
    return { by: entry.by, at: entry.at.toISOString() };
  }
  return { by: null, at: null };
}

/** Other people's changes to other fields since the version the person has seen, the latest of each. */
async function othersSince(tx: AuditTransaction, productId: string, actorId: string, saving: ProductField, seenVersion: number) {
  const others = new Map<ProductField, { field: ProductField; by: string | null; at: string }>();
  for (const entry of await history(tx, productId, ['product.saved'], LOOKED_BACK)) {
    if (entry.version <= seenVersion) break;
    if (entry.userId === actorId) continue;
    for (const field of changesOf(entry).keys()) {
      if (field !== saving && !others.has(field)) others.set(field, { field, by: entry.by, at: entry.at.toISOString() });
    }
  }
  return [...others.values()];
}

const PUBLISHING = ['product.published', 'product.unpublished', 'product.archived', 'product.restored'];
/** An Undo of Archive can put a product straight back on the shop. */
const wentLive = (entry: Entry) =>
  entry.action === 'product.published' ||
  (entry.action === 'product.restored' && (entry.details as { state?: string }).state === 'published');

/**
 * Who archived the product, or who published it since the screen's version. Undefined when a live
 * product was already live then.
 */
async function movedBy(tx: AuditTransaction, productId: string, state: ProductState, seenVersion: number) {
  const entries = await history(tx, productId, PUBLISHING, LOOKED_BACK);
  if (state === 'published') {
    const before = entries.find((entry) => entry.version <= seenVersion);
    if (before && wentLive(before)) return undefined;
  }
  const entry = entries.find((item) => (state === 'archived' ? item.action === 'product.archived' : wentLive(item)));
  // Live with no record of going live: nothing to say it has moved.
  if (!entry && state === 'published') return undefined;
  return { by: entry?.by ?? null, at: entry?.at.toISOString() ?? null };
}

/** Saves one field. Only a `saved` answer is kept for the token, so anything else can be sent again. */
export async function saveProductField(viewer: Viewer, input: FieldSave, deps: PricingDeps = defaultDeps()): Promise<FieldAnswer> {
  const refused = (message: string): FieldAnswer => ({ status: 'refused', message });
  if (!mayAttempt(viewer, 'products.edit')) return refused(refuse('forbidden').message);
  if (!input || typeof input !== 'object') return refused(refuse('invalid_details').message);
  const { productId, field, base, value, token, seenVersion } = input;
  if (!isId(productId)) return refused(refuse('not_found').message);
  // A missing value must not read as "clear it".
  if (!isField(field) || base === undefined || value === undefined || !Number.isSafeInteger(seenVersion) || !isId(token)) {
    return refused(refuse('invalid_details').message);
  }
  // The token stands for this value of this field of this product; with anything else it is refused.
  const action = `product.field:${productId}:${field}:${createHash('sha256').update(canonical(value)).digest('hex')}`;

  // An answer that saved nothing leaves by stopping the transaction, which also forgets the token.
  let notSaved: FieldAnswer | null = null;
  const leave = (answer: FieldAnswer): never => {
    notSaved = answer;
    stop('nothing_changed');
  };

  const result = await inTransaction(deps, async (tx) => {
    notSaved = null;
    const actor = await requireActor(tx, viewer, 'products.edit');
    await takePricingLock(tx);
    const answer = await once(tx, { token, userId: actor.id, action }, async () => {
      const row = await findRow(tx, productId);
      const changedSince = row.version > seenVersion;
      if (row.state === 'archived' || (row.state === 'published' && changedSince)) {
        const moved = await movedBy(tx, productId, row.state, seenVersion);
        if (moved) leave({ status: 'moved', state: row.state, ...moved });
      }
      if (!mayEditDetails(actor.role, row.state)) stop('forbidden');
      const current = await detailsOf(tx, row);
      if (UNUSED[current.method].includes(field)) stop('invalid_details');
      const wanted = asStored(current, field, value);
      if (!wanted.ok) return stop(wanted.reason, wanted.message);
      const stored = current[field];
      let version = row.version;
      if (!same(stored, wanted.value)) {
        const started = asStored(current, field, base);
        if (!same(stored, started.ok ? started.value : base)) {
          leave({ status: 'conflict', theirs: stored, ...(await whoSet(tx, productId, field, stored)) });
        }
        const next = { ...current, [field]: wanted.value };
        const saved = await applyDetails(tx, actor, row, current, next, liveProductNeedsMessage);
        // The checks can tidy the value back to what is stored: nothing was written.
        version = saved ?? row.version;
      }
      return {
        status: 'saved' as const,
        version,
        savedAt: (deps.now?.() ?? new Date()).toISOString(),
        others: changedSince ? await othersSince(tx, productId, actor.id, field, seenVersion) : [],
      };
    });
    return { ok: true as const, answer };
  });

  if (result.ok) return result.answer;
  if (notSaved) return notSaved;
  return result.reason === 'unavailable' || result.reason === 'busy' ? { status: 'unavailable' } : refused(result.message);
}
