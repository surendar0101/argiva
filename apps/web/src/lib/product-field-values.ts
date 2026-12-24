/**
 * A product's saved fields as both the server and Practice read and compare them: what each holds,
 * what a sent value is stored as, and when two are the same. No database and no browser.
 */
import { canonical } from '@argiva/domain';
import type { FieldName, ProductField, SilverValue } from '../server/admin/product-fields';
import { parseDraft, type ProductDetails } from './product-schema';
import { refuse } from './refusal-messages';
import type { PricingMethod } from '@argiva/domain';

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
export const isField = (value: unknown): value is FieldName => typeof value === 'string' && Object.hasOwn(FIELDS, value);
export const NAMES = Object.keys(FIELDS) as FieldName[];

type SilverKey = 'silverCategoryId' | 'purity' | 'finish';
const SILVER_KEYS: readonly SilverKey[] = ['silverCategoryId', 'purity', 'finish'];
/** A product made by piece rate has no silver category, and a calculator one no purity or finish of its own. */
export const SILVER_OF: Record<PricingMethod, readonly SilverKey[]> = {
  calculator: ['silverCategoryId'],
  piece_rate: ['purity', 'finish'],
};
export const isSilverKey = (key: string): key is SilverKey => (SILVER_KEYS as readonly string[]).includes(key);
export const SETUP_KEYS: readonly string[] = ['tracking', 'method', 'sizeListId'];
/** Everything a save of details can change, under its stored name. */
export const DETAIL_KEYS = [...NAMES.filter((name) => name !== 'silver'), ...SILVER_KEYS, ...SETUP_KEYS, 'lineOverrides'];

/** The order of tags and of shown charges means nothing. */
const unordered = (value: unknown): unknown => {
  if (Array.isArray(value)) return [...(value as unknown[])].sort();
  if (value && typeof value === 'object' && 'breakdownLineIds' in value) {
    return { ...value, breakdownLineIds: unordered(value.breakdownLineIds) };
  }
  return value;
};
export const same = (a: unknown, b: unknown) => canonical(unordered(a)) === canonical(unordered(b));

type FieldValue = ProductDetails[ProductField] | SilverValue;

/** A field's value in these details. */
export function readField(details: ProductDetails, field: FieldName): FieldValue {
  if (field !== 'silver') return details[field];
  return Object.fromEntries(SILVER_OF[details.method].map((key) => [key, details[key]])) as SilverValue;
}

/**
 * A product's saved-field values as the saving engine starts from them (`values`, and `read()`): the
 * same reading a save compares a base with, so that nothing clashes with itself.
 */
export function fieldValues(product: ProductDetails): Record<FieldName, unknown> {
  return Object.fromEntries(NAMES.map((name) => [name, readField(product, name)])) as Record<FieldName, unknown>;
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
export function asStored(current: ProductDetails, field: FieldName, raw: unknown) {
  const sent = patchOf(current.method, field, raw);
  if (!sent) return refuse('invalid_details');
  // A limit stored before it was capped must not stop other fields being saved.
  const parsed = parseDraft({ ...current, lowStockLimit: null, ...sent });
  if (!parsed.ok) return parsed;
  const patch = Object.fromEntries(Object.keys(sent).map((key) => [key, parsed.details[key as keyof ProductDetails]]));
  return { ok: true as const, patch: patch as Partial<ProductDetails>, value: readField({ ...current, ...patch }, field) };
}
