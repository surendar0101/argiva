import type { FinishType, PurityGrade } from '@argiva/db';
import { can, canonical, mayEditDetails, type PricingMethod, type ProductState } from '@argiva/domain';
import { createHash } from 'node:crypto';
import { keptOverrides } from '../../lib/product-charges';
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
  written,
  type PricingDeps,
} from './pricing-shared';
import { parseDraft, type ProductDetails } from './product-draft';
import { changesSince, lastSet, movedBy, VERSION_ACTIONS, type Elsewhere } from './product-history';
import { detailsOf, findRow } from './product-reads';
import { applyDetails } from './products';

/**
 * Saving one field of a product, as a screen that saves by itself does it. The screen sends the
 * value the person started from, so two people clash only on the same field. The checks and the
 * write are `applyDetails`, the same as a full save (products.ts).
 *
 * Who changed what comes from History (product-history.ts), never from `updated_by`: many other
 * changes set that. History may not explain a value (nothing then names a person).
 */

/** The three details behind the one "Silver" picker. */
type SilverKey = 'silverCategoryId' | 'purity' | 'finish';
/** Which of them a product holds follows how its price is set. */
export type SilverValue = { silverCategoryId: string } | { purity: PurityGrade; finish: FinishType };

/** Every detail but silver, and those that restructure a product or set its charges; those are saved whole. */
export type ProductField = Exclude<keyof ProductDetails, 'tracking' | 'method' | 'sizeListId' | 'lineOverrides' | SilverKey>;
export type FieldName = ProductField | 'silver';

// A record, not a list, so that a new detail cannot be forgotten here.
const FIELDS: Record<FieldName, true> = {
  name: true,
  code: true,
  categoryId: true,
  silver: true,
  purityVerified: true,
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
const isField = (value: unknown): value is FieldName => typeof value === 'string' && Object.hasOwn(FIELDS, value);
const NAMES = Object.keys(FIELDS) as FieldName[];

const SILVER_KEYS: readonly SilverKey[] = ['silverCategoryId', 'purity', 'finish'];
/** A product made by piece rate has no silver category, and a calculator one no purity or finish of its own. */
const SILVER_OF: Record<PricingMethod, readonly SilverKey[]> = {
  calculator: ['silverCategoryId'],
  piece_rate: ['purity', 'finish'],
};
const isSilverKey = (key: string): key is SilverKey => (SILVER_KEYS as readonly string[]).includes(key);
const SETUP_KEYS: readonly string[] = ['tracking', 'method', 'sizeListId'];
/** Everything a save of details can change, under its stored name. */
const DETAIL_KEYS = [...NAMES.filter((name) => name !== 'silver'), ...SILVER_KEYS, ...SETUP_KEYS, 'lineOverrides'];

export interface FieldSave {
  /**
   * Whose page sends this. It only stops a page one person left open from saving under another's
   * sign-in on a shared phone: the actor is always the signed-in viewer.
   */
  person: string;
  productId: string;
  field: FieldName;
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

interface Who {
  by: string | null;
  at: string;
  /** The person's own account made it, somewhere else or in a save whose answer this page never got. */
  mine?: boolean;
  /** The product version the change made. */
  version?: number;
}
interface Other extends Who {
  field: FieldName;
}
interface Change extends Who {
  what: Elsewhere;
}

/** A null `by` (and `at`): History does not say who, so the screen says it was changed, by nobody named. */
export type FieldAnswer =
  | {
      status: 'saved';
      version: number;
      savedAt: string;
      /** The saved field as kept, and any other field this save changed. */
      stored: Partial<Record<FieldName, unknown>>;
      /** This save made `version`: false or absent when there was nothing to write. */
      wrote?: boolean;
      /**
       * Fields, and then the rest, changed since `seenVersion`, by anyone and not by this save: the
       * latest of each, with `mine` for the person's own.
       */
      others: Other[];
      elsewhere: Change[];
      /** The save also changed something the page draws that is no field, so it must load the product again. */
      reload?: true;
      /** Present when a version since `seenVersion` has no History entry, so the lists may be short. */
      unexplained?: true;
    }
  | { status: 'conflict'; theirs: unknown; mine: boolean; by: string | null; at: string | null }
  | { status: 'moved'; state: ProductState; by: string | null; at: string | null }
  | { status: 'refused'; message: string }
  /** The page belongs to someone other than who is signed in now, so it should hide what it holds. */
  | { status: 'other_person' }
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

type FieldValue = ProductDetails[ProductField] | SilverValue;

/** A field's value in these details. */
function read(details: ProductDetails, field: FieldName): FieldValue {
  if (field !== 'silver') return details[field];
  return Object.fromEntries(SILVER_OF[details.method].map((key) => [key, details[key]])) as SilverValue;
}

/**
 * A product's saved-field values as the saving engine starts from them (`values`, and `read()`): the
 * same reading a save compares a base with, so that nothing clashes with itself.
 */
export function fieldValues(product: ProductDetails): Record<FieldName, unknown> {
  return Object.fromEntries(NAMES.map((name) => [name, read(product, name)])) as Record<FieldName, unknown>;
}

/**
 * The details a sent value stands for. Null when a silver choice is not exactly the one this way of
 * pricing takes: half of it must not read as "clear the rest", and the other kind would be dropped.
 */
function patchOf(method: PricingMethod, field: FieldName, raw: unknown): Record<string, unknown> | null {
  if (field !== 'silver') return { [field]: raw };
  if (!raw || typeof raw !== 'object') return null;
  const sent = raw as Record<string, unknown>;
  const keys = SILVER_OF[method];
  const fits =
    keys.every((key) => sent[key] !== undefined) &&
    Object.keys(sent).every((key) => isSilverKey(key) && (keys.includes(key) || sent[key] === null));
  return fits ? Object.fromEntries(keys.map((key) => [key, sent[key]])) : null;
}

/**
 * `raw` as it would be stored in this field: trimmed, empty text as nothing, and so on, by the same
 * rules as every save. `patch` is what to change in the details for it.
 */
function asStored(current: ProductDetails, field: FieldName, raw: unknown) {
  const sent = patchOf(current.method, field, raw);
  if (!sent) return refuse('invalid_details');
  // A limit stored before it was capped must not stop other fields being saved.
  const parsed = parseDraft({ ...current, lowStockLimit: null, ...sent });
  if (!parsed.ok) return parsed;
  const patch = Object.fromEntries(Object.keys(sent).map((key) => [key, parsed.details[key as keyof ProductDetails]]));
  return { ok: true as const, patch: patch as Partial<ProductDetails>, value: read({ ...current, ...patch }, field) };
}

/** Who put the field at the value stored now, or nobody when History does not show it. */
async function whoSet(tx: AuditTransaction, productId: string, actorId: string, current: ProductDetails, field: FieldName) {
  const keys = field === 'silver' ? SILVER_OF[current.method] : [field];
  const entry = await lastSet(tx, productId, keys);
  const value = entry && (field === 'silver' ? entry.set : entry.set[field]);
  // Something that is not in History has changed it since: naming this person would be wrong.
  if (!entry || !same(value, read(current, field))) return { mine: false, by: null, at: null };
  return { mine: entry.userId === actorId, by: entry.by, at: entry.at };
}

/** What was changed since the version the person has seen, not counting this save: the latest of each. */
async function since(
  tx: AuditTransaction,
  productId: string,
  actorId: string,
  saving: FieldName,
  seenVersion: number,
  /** The version before this save. */
  version: number,
) {
  const others = new Map<FieldName, Other>();
  const elsewhere = new Map<Elsewhere, Change>();
  const explained = new Set<number>();
  for (const entry of await changesSince(tx, productId, seenVersion, DETAIL_KEYS)) {
    // The save being made.
    if (entry.version > version) continue;
    explained.add(entry.version);
    const { by, at } = entry;
    const who = { by, at, version: entry.version, ...(entry.userId === actorId ? { mine: true } : {}) };
    const note = (what: Elsewhere) => {
      if (!elsewhere.has(what)) elsewhere.set(what, { what, ...who });
    };
    const group = VERSION_ACTIONS[entry.action];
    if (group !== 'fields') {
      note(group);
      continue;
    }
    for (const key of entry.changed) {
      if (SETUP_KEYS.includes(key)) note('setup');
      else if (key === 'lineOverrides') note('charges');
      else if (key !== 'shownFields' || !same(...entry.shown)) {
        const field = isSilverKey(key) ? 'silver' : (key as ProductField);
        if (field !== saving && !others.has(field)) others.set(field, { field, ...who });
      }
    }
  }
  return {
    others: [...others.values()],
    elsewhere: [...elsewhere.values()],
    ...(explained.size < version - seenVersion ? { unexplained: true as const } : {}),
  };
}

/** Saves one field. Only a `saved` answer is kept for the token, so anything else can be sent again. */
export async function saveProductField(viewer: Viewer, input: FieldSave, deps: PricingDeps = defaultDeps()): Promise<FieldAnswer> {
  const refused = (message: string): FieldAnswer => ({ status: 'refused', message });
  if (!input || typeof input !== 'object' || !isId(input.person)) return refused(refuse('invalid_details').message);
  // Before anything else is read or written, also before this viewer's role is looked at.
  if (input.person !== viewer.id) return { status: 'other_person' };
  if (!mayAttempt(viewer, 'products.edit')) return refused(refuse('forbidden').message);
  const { productId, field, base, value, token, seenVersion } = input;
  if (!isId(productId)) return refused(refuse('not_found').message);
  const sent = written(value);
  // A missing value must not read as "clear it".
  if (!isField(field) || sent === null || written(base) === null || !Number.isSafeInteger(seenVersion) || !isId(token)) {
    return refused(refuse('invalid_details').message);
  }
  // The token stands for this value of this field of this product; with anything else it is refused.
  const action = `product.field:${productId}:${field}:${createHash('sha256').update(sent).digest('hex')}`;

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
      // No screen can have seen a version that does not exist yet.
      if (seenVersion > row.version) stop('invalid_details');
      const changedSince = row.version > seenVersion;
      if (row.state === 'archived' || (row.state === 'published' && changedSince)) {
        const moved = await movedBy(tx, productId, row.state, seenVersion, actor.id);
        if (moved) leave({ status: 'moved', state: row.state, ...moved });
      }
      if (!mayEditDetails(actor.role, row.state)) stop('forbidden');
      const current = await detailsOf(tx, row);
      if (current.method === 'calculator' && field === 'purityVerified') stop('invalid_details');
      const wanted = asStored(current, field, value);
      if (!wanted.ok) return stop(wanted.reason, wanted.message);
      const stored = read(current, field);
      let version = row.version;
      let after = current;
      if (!same(stored, wanted.value)) {
        const started = asStored(current, field, base);
        if (!same(stored, started.ok ? started.value : base)) {
          leave({ status: 'conflict', theirs: stored, ...(await whoSet(tx, productId, actor.id, current, field)) });
        }
        const next = { ...current, ...wanted.patch };
        // A product's charge changes belong to one silver type's charges (lib/product-charges.ts).
        if (field === 'silver' && current.method === 'calculator') {
          next.lineOverrides = keptOverrides(can(actor.role, 'products.price'), current, next);
        }
        const saved = await applyDetails(tx, actor, row, current, next, liveProductNeedsMessage);
        // The checks can tidy the value back to what is stored: nothing was written.
        if (saved !== null) {
          version = saved;
          after = await detailsOf(tx, await findRow(tx, productId));
        }
      }
      const changed = NAMES.filter((name) => name === field || !same(read(current, name), read(after, name)));
      return {
        status: 'saved' as const,
        version,
        ...(version > row.version ? { wrote: true } : {}),
        ...(same(current.lineOverrides, after.lineOverrides) ? {} : { reload: true as const }),
        savedAt: (deps.now?.() ?? new Date()).toISOString(),
        stored: Object.fromEntries(changed.map((name) => [name, read(after, name)])),
        ...(changedSince
          ? await since(tx, productId, actor.id, field, seenVersion, row.version)
          : { others: [] as Other[], elsewhere: [] as Change[] }),
      };
    });
    return { ok: true as const, answer };
  });

  if (result.ok) return result.answer;
  if (notSaved) return notSaved;
  return result.reason === 'unavailable' || result.reason === 'busy' ? { status: 'unavailable' } : refused(result.message);
}
