/**
 * What a product, a size list, an occasion or style, and the stock numbers may be saved with. The
 * services and the practice area both read what was sent with these.
 */
import type { FinishType, PurityGrade, ShownFields } from '@argiva/db';
import { canonical, settleSilver, type PricingMethod, type Tracking } from '@argiva/domain';
import type { ChargeLine, ChargeOverride } from '@argiva/pricing';
import { z } from 'zod';
import { FINISH_LABELS, PURITY_LABELS } from './pricing-labels';
import {
  MAX_AMOUNT_PAISE,
  MAX_LINES,
  MAX_LOW_STOCK_LIMIT,
  MAX_PRODUCT_CODE_LENGTH,
  MAX_PRODUCT_TEXT_LENGTH,
  MAX_QUANTITY,
  MAX_SIZE_LABEL_LENGTH,
  MAX_SIZE_VALUES,
  MAX_WEIGHT_CENTIGRAMS,
} from './pricing-limits';
import { chargeIds, overridesProblem } from './product-charges';
import { METHOD_LABELS, TRACKING_LABELS } from './product-labels';
import { refusalFor, refuse, type PricingRefusal, type PricingRefusalReason } from './refusal-messages';
import { label, lineSchema, nameSchema, VALUE_MESSAGE } from './value-schemas';

export interface ProductDraft {
  name: string;
  code: string;
  categoryId: string;
  tracking: Tracking;
  method: PricingMethod;
  /** Calculator only. */
  silverCategoryId?: string | null | undefined;
  /** Piece rate only. */
  purity?: PurityGrade | null | undefined;
  purityVerified?: boolean | null | undefined;
  finish?: FinishType | null | undefined;
  /** Empty means one size. */
  sizeListId?: string | null | undefined;
  description?: string | null | undefined;
  careInstructions?: string | null | undefined;
  returnEligibility?: string | null | undefined;
  dimensions?: string | null | undefined;
  shippingWeightCentigrams?: number | null | undefined;
  packageNote?: string | null | undefined;
  searchTitle?: string | null | undefined;
  searchDescription?: string | null | undefined;
  soldAsPair?: boolean | undefined;
  /** Empty means the overall limit. */
  lowStockLimit?: number | null | undefined;
  occasionIds?: string[] | undefined;
  styleIds?: string[] | undefined;
  lineOverrides?: ChargeOverride[] | undefined;
  shownFields?: ShownFields | undefined;
}

/** The stored fields of a product, every one present. */
export interface ProductDetails {
  name: string;
  code: string;
  categoryId: string;
  tracking: Tracking;
  method: PricingMethod;
  silverCategoryId: string | null;
  purity: PurityGrade | null;
  purityVerified: boolean | null;
  finish: FinishType | null;
  sizeListId: string | null;
  description: string | null;
  careInstructions: string | null;
  returnEligibility: string | null;
  dimensions: string | null;
  shippingWeightCentigrams: number | null;
  packageNote: string | null;
  searchTitle: string | null;
  searchDescription: string | null;
  soldAsPair: boolean;
  lowStockLimit: number | null;
  occasionIds: string[];
  styleIds: string[];
  lineOverrides: ChargeOverride[];
  shownFields: ShownFields;
}

const keysOf = <K extends string>(labels: Record<K, string>) => Object.keys(labels) as [K, ...K[]];
const TRACKINGS = keysOf(TRACKING_LABELS);
const METHODS = keysOf(METHOD_LABELS);
const PURITIES = keysOf(PURITY_LABELS);
const FINISHES = keysOf(FINISH_LABELS);

const MAX_TAGS = 100;

const codeSchema = z
  .string()
  .trim()
  .max(MAX_PRODUCT_CODE_LENGTH)
  .regex(/^[A-Za-z0-9-]*[A-Za-z0-9][A-Za-z0-9-]*$/)
  .transform((code) => code.toUpperCase());

/** Ordinary text over several lines; empty is stored as nothing. */
const text = (field: string) => {
  const message = `Keep the ${field} to ${MAX_PRODUCT_TEXT_LENGTH} characters of ordinary text.`;
  return z
    .string(message)
    .transform((value) => value.replace(/\r\n?/g, '\n').normalize('NFC').trim())
    .pipe(
      z
        .string()
        .max(MAX_PRODUCT_TEXT_LENGTH, message)
        .regex(/^(?:[^\p{Cc}\p{Cs}]|[\n\t])*$/u, message),
    )
    .nullish()
    .transform((value) => value || null);
};

const wholeNumber = z
  .number()
  .int()
  .min(0)
  .max(MAX_AMOUNT_PAISE)
  .nullish()
  .transform((value) => value ?? null);

export const limitSchema = z.number().int().min(0).max(MAX_LOW_STOCK_LIMIT);

const reference = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  .transform((id) => id.toLowerCase());
const optionalReference = reference.nullish().transform((id) => id ?? null);
const references = z
  .array(reference)
  .max(MAX_TAGS)
  .default([])
  .transform((ids) => [...new Set(ids)].sort());

const AGAIN = 'remove it and add it again.';
const lineId = z.string(AGAIN).regex(/^[A-Za-z0-9_-]{1,64}$/, AGAIN);
const amount = z.number(VALUE_MESSAGE).int(VALUE_MESSAGE).min(0, VALUE_MESSAGE).max(MAX_AMOUNT_PAISE, VALUE_MESSAGE);
const overrideSchema = z.discriminatedUnion(
  'kind',
  [
    z.object({ kind: z.literal('change'), id: lineId, value: amount }),
    z.object({ kind: z.literal('remove'), id: lineId }),
    z.object({ kind: z.literal('add'), line: lineSchema }),
  ],
  AGAIN,
);

/** The charge changes of a product or of one of its pieces. */
export const overridesSchema = z
  .array(overrideSchema, 'Check the charges.')
  .max(MAX_LINES * 2, 'Use fewer charge changes.');

const draftSchema = z.object({
  name: nameSchema,
  code: codeSchema,
  categoryId: reference,
  tracking: z.enum(TRACKINGS),
  method: z.enum(METHODS),
  silverCategoryId: optionalReference,
  purity: z.enum(PURITIES).nullish(),
  purityVerified: z.boolean().nullish(),
  finish: z.enum(FINISHES).nullish(),
  sizeListId: optionalReference,
  description: text('description'),
  careInstructions: text('care instructions'),
  returnEligibility: text('return eligibility'),
  dimensions: text('dimensions'),
  shippingWeightCentigrams: wholeNumber,
  packageNote: text('package note'),
  searchTitle: text('search title'),
  searchDescription: text('search description'),
  soldAsPair: z.boolean().default(false),
  lowStockLimit: limitSchema.nullish().transform((value) => value ?? null),
  occasionIds: references,
  styleIds: references,
  lineOverrides: overridesSchema.default([]),
  shownFields: z
    .object({
      weight: z.boolean(),
      perPair: z.boolean(),
      breakdownLineIds: z.array(lineId).max(MAX_LINES * 2),
    })
    .default({ weight: false, perPair: false, breakdownLineIds: [] }),
});

const REASONS: Record<string, PricingRefusalReason> = {
  name: 'invalid_name',
  code: 'invalid_code',
  categoryId: 'invalid_category',
  silverCategoryId: 'invalid_silver_category',
  purity: 'invalid_purity',
  purityVerified: 'invalid_purity',
  finish: 'invalid_finish',
  sizeListId: 'invalid_size_list',
  description: 'invalid_text',
  careInstructions: 'invalid_text',
  returnEligibility: 'invalid_text',
  dimensions: 'invalid_text',
  shippingWeightCentigrams: 'invalid_weight',
  packageNote: 'invalid_text',
  searchTitle: 'invalid_text',
  searchDescription: 'invalid_text',
  lowStockLimit: 'invalid_limit',
  occasionIds: 'invalid_occasions',
  styleIds: 'invalid_styles',
  lineOverrides: 'invalid_lines',
};

export function parseDraft(input: unknown): { ok: true; details: ProductDetails } | PricingRefusal {
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return refusalFor(parsed.error, REASONS);
  const settled = settleSilver(parsed.data);
  return settled.ok ? settled : refuse(settled.reason);
}

/** Each chosen tag must exist, and one not already on the product must not be retired. */
const badTags = (chosen: string[], found: { id: string; retired: boolean }[], already: string[]) =>
  found.length !== chosen.length || found.some((tag) => tag.retired && !already.includes(tag.id));

/**
 * Checks what a product refers to, as the caller found it: a retired reference is kept, and only a
 * newly chosen one must be in use. Returns the details to save: the breakdown keeps only charges the
 * product has.
 */
export function settleReferences(
  next: ProductDetails,
  current: ProductDetails | null,
  found: {
    category: { active: boolean } | undefined;
    /** The chosen silver category, if the product has one and it exists. */
    silver: { active: boolean; lines: ChargeLine[] } | undefined;
    sizeList: boolean;
    /** Those of the chosen ids that exist. */
    occasions: { id: string; retired: boolean }[];
    styles: { id: string; retired: boolean }[];
  },
): { ok: true; details: ProductDetails } | { ok: false; reason: PricingRefusalReason; message?: string } {
  const wrong = (reason: PricingRefusalReason, message?: string) => ({ ok: false as const, reason, ...(message ? { message } : {}) });
  let breakdownLineIds: string[] = [];
  const { category, silver } = found;
  if (!category || (!category.active && current?.categoryId !== next.categoryId)) return wrong('invalid_category');
  if (next.silverCategoryId) {
    const kept = current?.silverCategoryId === next.silverCategoryId;
    if (!silver || (!silver.active && !kept)) return wrong('invalid_silver_category');
    // Unchanged charge changes are not checked again: the category may have changed since, and that
    // must not stop other details being saved. Pricing reports it.
    if (!kept || canonical(current?.lineOverrides) !== canonical(next.lineOverrides)) {
      const problem = overridesProblem(silver.lines, next.lineOverrides);
      if (problem) return wrong('invalid_lines', problem);
    }
    const known = chargeIds(silver.lines, next.lineOverrides);
    breakdownLineIds = [...new Set(next.shownFields.breakdownLineIds)].filter((id) => known.has(id));
  }
  if (next.sizeListId && !found.sizeList) return wrong('invalid_size_list');
  if (badTags(next.occasionIds, found.occasions, current?.occasionIds ?? [])) return wrong('invalid_occasions');
  if (badTags(next.styleIds, found.styles, current?.styleIds ?? [])) return wrong('invalid_styles');
  return { ok: true, details: { ...next, shownFields: { ...next.shownFields, breakdownLineIds } } };
}

export interface SizeListInput {
  id?: string | undefined;
  expectedVersion?: number | undefined;
  name: string;
  /** Every value, in order. One left out is deleted, or retired if a product uses it. */
  values: { id?: string | undefined; label: string; retired: boolean }[];
}

export interface TagInput {
  id?: string | undefined;
  name: string;
  retired: boolean;
}

const valueSchema = z.object({
  id: z.string().optional(),
  label: label(MAX_SIZE_LABEL_LENGTH, 'size'),
  retired: z.boolean(),
});
export const sizeListSchema = z.object({
  id: z.string().optional(),
  expectedVersion: z.number().int().optional(),
  name: nameSchema,
  values: z.array(valueSchema).max(MAX_SIZE_VALUES),
});
export const tagSchema = z.object({ id: z.string().optional(), name: nameSchema, retired: z.boolean() });

/** A piece's charge changes, under their field name so a refusal names the charge. */
export const pieceChargesSchema = z.object({ lineOverrides: overridesSchema.optional() });

export const weightSchema = z.number().int().min(1).max(MAX_WEIGHT_CENTIGRAMS);
const sizesSchema = z
  .array(z.object({ sizeValueId: z.string().nullable(), weightCentigrams: weightSchema.nullish() }))
  .max(MAX_SIZE_VALUES);
export const quantitySchema = z.number().int().min(0).max(MAX_QUANTITY);
export const typedPriceSchema = z.number().int().min(1).max(MAX_AMOUNT_PAISE).optional();

export type TickedSizes = { sizeValueId: string | null; weightCentigrams: number | null }[];

/** The ticked sizes of a product, every weight present, or why they cannot be read. */
export function parseSizes(input: unknown): { ok: true; sizes: TickedSizes } | PricingRefusal {
  const parsed = sizesSchema.safeParse(input);
  if (!parsed.success) {
    return refuse(parsed.error.issues[0]?.path[1] === 'weightCentigrams' ? 'invalid_item_weight' : 'invalid_sizes');
  }
  return {
    ok: true,
    sizes: parsed.data.map((size) => ({
      sizeValueId: size.sizeValueId?.toLowerCase() ?? null,
      weightCentigrams: size.weightCentigrams ?? null,
    })),
  };
}
