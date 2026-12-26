/**
 * Checks practice data completely before it is used, so that nothing stored on the device, changed or
 * half written, can break a screen. Product details are read with the real draft's own rules.
 */
import { checkOffer, missingForPublishing } from '@argiva/domain';
import { z } from 'zod';
import {
  MAX_AMOUNT_PAISE,
  MAX_GST_BASIS_POINTS,
  MAX_LOW_STOCK_LIMIT,
  MAX_NAME_LENGTH,
  MAX_PRODUCT_CODE_LENGTH,
  MAX_QUANTITY,
  MAX_SIZE_LABEL_LENGTH,
  MAX_SIZE_VALUES,
  MAX_WEIGHT_CENTIGRAMS,
} from '../../../../lib/pricing-limits';
import { isPhotoAlt, MAX_PHOTOS } from '../../../../lib/photo-files';
import { FINISH_LABELS, PURITY_LABELS, ROUNDING_STEPS } from '../../../../lib/pricing-labels';
import { overridesSchema, parseDraft } from '../../../../lib/product-schema';
import { label, linesSchema, nameSchema } from '../../../../lib/value-schemas';
import type { PracticeOffer, PracticeOfferRequest, PracticeProduct, PracticeProducts } from './types';

export const MAX_PRACTICE_PRODUCTS = 20;
export const MAX_PRACTICE_PIECES = 300;
const MAX_PRACTICE_SIZE_LISTS = 20;
const MAX_PRACTICE_OFFERS = 2 * MAX_PRACTICE_PIECES;
const MAX_PRACTICE_TAGS = 40;
const MAX_PRACTICE_CHOICES = 40;
/** Far more than ordinary practice needs; anything longer is not kept or read. */
export const MAX_STORED_LENGTH = 2_000_000;

const id = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const positive = z.number().int().min(1).max(MAX_AMOUNT_PAISE);
const weight = z.number().int().min(1).max(MAX_WEIGHT_CENTIGRAMS).nullable();
const when = z.iso.datetime();

const keysOf = <K extends string>(labels: Record<K, string>) => Object.keys(labels) as [K, ...K[]];

export const roundingSchema = z.strictObject({
  stepPaise: z.union(ROUNDING_STEPS.map((step) => z.literal(step))),
  mode: z.enum(['nearest', 'up']),
});
export const gstSchema = z.strictObject({
  enabled: z.boolean(),
  rateBasisPoints: z.number().int().min(0).max(MAX_GST_BASIS_POINTS),
});

export const silverSchema = z.strictObject({
  id,
  name: nameSchema,
  ratePaisePerGram: positive,
  purity: z.enum(keysOf(PURITY_LABELS)),
  purityVerified: z.boolean(),
  finish: z.enum(keysOf(FINISH_LABELS)),
  lines: linesSchema,
  active: z.boolean(),
});

const settings = { rounding: roundingSchema, gst: gstSchema, typedPricePaise: positive.optional() };
const price = z.strictObject({
  beforeGstPaise: count,
  finalPaise: count,
  handSet: z.boolean(),
  input: z.discriminatedUnion('method', [
    z.strictObject({ method: z.literal('piece_rate'), ...settings }),
    z.strictObject({
      method: z.literal('calculator'),
      weightCentigrams: positive.optional(),
      ratePaisePerGram: positive.optional(),
      lines: linesSchema,
      overrides: overridesSchema.optional(),
      ...settings,
    }),
  ]),
});

const size = z.strictObject({
  id,
  sizeValueId: id.nullable(),
  quantity: z.number().int().min(0).max(MAX_QUANTITY),
  weightCentigrams: weight,
  price: price.nullable(),
  priceVersion: count,
  version: count.optional(),
});

const piece = z.strictObject({
  id,
  sizeId: id,
  code: z.string().min(1).max(MAX_PRODUCT_CODE_LENGTH + 10),
  weightCentigrams: weight,
  state: z.enum(['waiting_price', 'available', 'sold', 'withdrawn']),
  lineOverrides: overridesSchema,
  price: price.nullable(),
  priceVersion: count,
  version: count.optional(),
});

/** No picture is ever stored: only where the photo is and what it is described as. */
const photo = z.strictObject({ id, pieceId: id.nullable(), alt: z.string().refine(isPhotoAlt) });

/** What a product holds besides its details. */
const productRecord = z.object({
  id,
  state: z.enum(['draft', 'published', 'archived']),
  nextPieceNumber: z.number().int().min(1),
  createdAt: when,
  updatedAt: when,
  version: count.optional(),
  stateVersion: count.optional(),
  archivedFrom: z.enum(['draft', 'published']).optional(),
  archivedAt: when.optional(),
  sizes: z.array(size).max(MAX_SIZE_VALUES),
  pieces: z.array(piece).max(MAX_PRACTICE_PIECES),
  photos: z.array(photo).max(MAX_PHOTOS * (MAX_PRACTICE_PIECES + 1)).default([]),
});

const product = z.unknown().transform((value, context): PracticeProduct => {
  const record = productRecord.safeParse(value);
  const draft = parseDraft(value);
  // The cast only settles how optional fields are typed.
  if (record.success && draft.ok) return { ...draft.details, ...record.data } as PracticeProduct;
  context.addIssue({ code: 'custom', message: 'not a product' });
  return z.NEVER;
});

const tag = z.strictObject({ id, name: nameSchema, retired: z.boolean() });

const request = z.strictObject({
  id,
  productId: id,
  type: z.enum(['size', 'piece']),
  targetId: id,
  baseVersion: count,
  before: price.nullable(),
  price,
  basisKey: z.string(),
  createdAt: when,
  batchId: id.optional(),
});

const rateRequest = z.strictObject({
  id,
  batchId: id,
  silverCategoryId: id,
  baseVersion: count,
  before: positive,
  ratePaisePerGram: positive,
  createdAt: when,
});

/** A practice silver category as stored: what a save takes, and when it last changed. */
const storedSilver = silverSchema.extend({ version: count.optional(), updatedAt: when.optional(), rateAt: when.optional() });

/** Dates are only read as far as being real days: whether one has passed depends on the day. */
const EARLIEST = '0000-01-01';
const offerValues = z
  .strictObject({
    percentBasisPoints: z.number().int().min(1).max(9999).optional(),
    priceBeforeGstPaise: positive.optional(),
    startsOn: z.string().nullable(),
    endsOn: z.string().nullable(),
  })
  .nullable();
const offerType = z.enum(['product', 'size', 'piece']);

const offerRecord = z
  .strictObject({ type: offerType, targetId: id, version: count, offer: offerValues })
  .refine((one) => one.offer === null || checkOffer(one.type, one.offer, EARLIEST) === null);

const offerRequest = z
  .strictObject({ id, type: offerType, targetId: id, baseVersion: count, before: offerValues, offer: offerValues, createdAt: when })
  .refine((one) => (one.before === null || checkOffer(one.type, one.before, EARLIEST) === null) && (one.offer === null || checkOffer(one.type, one.offer, EARLIEST) === null));

const whatsappSchema = z.strictObject({ enabled: z.boolean(), number: z.string().max(20) });
/** Missing or damaged reads as off with no number. */
const lenientWhatsapp = z.unknown().optional().transform((value) => {
  const read = whatsappSchema.safeParse(value);
  return read.success ? read.data : { enabled: false, number: '' };
});

/** Missing, or damaged in part or whole: the damaged part is simply not there, so practice never breaks over an offer. */
const lenient = <T>(schema: z.ZodType<T>) =>
  z.unknown().optional().transform((value): T[] =>
    Array.isArray(value)
      ? value.slice(0, MAX_PRACTICE_OFFERS).flatMap((item) => {
          const read = schema.safeParse(item);
          return read.success ? [read.data] : [];
        })
      : [],
  );

const unique = (values: readonly (string | null)[]) => new Set(values).size === values.length;
const ids = (list: readonly { id: string }[]) => list.map((item) => item.id);

/** Photos belong to the product or one of its pieces, at most MAX_PHOTOS each, and a published product keeps what it needs. */
function photosFit(one: PracticeProduct): boolean {
  const pieceIds = new Set(ids(one.pieces));
  const places = new Map<string | null, number>();
  for (const item of one.photos) {
    if (item.pieceId !== null && (one.tracking !== 'piece' || !pieceIds.has(item.pieceId))) return false;
    places.set(item.pieceId, (places.get(item.pieceId) ?? 0) + 1);
  }
  if ([...places.values()].some((count) => count > MAX_PHOTOS)) return false;
  return one.state !== 'published' || publishable(one);
}

/** A published product may have lost its price or stock, but not anything else it needed. */
const publishable = (one: PracticeProduct): boolean => missingForPublishing(one).every((item) => item === 'priced_stock');

/** Everything a record points at must be there. */
function holdsTogether(data: PracticeProducts): boolean {
  const known = {
    categories: new Set(ids(data.categories)),
    silver: new Set(ids(data.silver)),
    occasions: new Set(ids(data.occasions)),
    styles: new Set(ids(data.styles)),
  };
  const lists = [data.categories, data.silver, data.sizeLists, data.occasions, data.styles, data.products, data.requests];
  if (!lists.every((list) => unique(ids(list)))) return false;
  const pieces = data.products.flatMap((one) => one.pieces);
  if (pieces.length > MAX_PRACTICE_PIECES || !unique(pieces.map((one) => one.code)) || !unique(ids(pieces))) return false;
  if (!unique(data.products.flatMap((one) => ids(one.sizes)))) return false;
  if (!unique(data.products.flatMap((one) => ids(one.photos)))) return false;
  const productsFit = data.products.every((one) => {
    const list = data.sizeLists.find((item) => item.id === one.sizeListId);
    if (one.sizeListId && !list) return false;
    const values = new Set<string | null>(list ? ids(list.values) : [null]);
    const sizes = new Set(ids(one.sizes));
    return (
      known.categories.has(one.categoryId) &&
      (!one.silverCategoryId || known.silver.has(one.silverCategoryId)) &&
      one.occasionIds.every((item) => known.occasions.has(item)) &&
      one.styleIds.every((item) => known.styles.has(item)) &&
      unique(one.sizes.map((item) => item.sizeValueId)) &&
      one.sizes.every((item) => values.has(item.sizeValueId)) &&
      one.pieces.every((item) => sizes.has(item.sizeId)) &&
      photosFit(one)
    );
  });
  return (
    productsFit &&
    unique(data.requests.map((one) => one.targetId)) &&
    data.requests.every((one) => {
      const owner = data.products.find((item) => item.id === one.productId);
      return !!owner && ids(one.type === 'size' ? owner.sizes : owner.pieces).includes(one.targetId);
    })
  );
}

const practice = z.strictObject({
  revision: count,
  rounding: roundingSchema,
  gst: gstSchema,
  whatsapp: lenientWhatsapp,
  categories: z.array(z.strictObject({ id, name: z.string().min(1).max(MAX_NAME_LENGTH), active: z.boolean() })).max(MAX_PRACTICE_CHOICES),
  silver: z.array(storedSilver).max(MAX_PRACTICE_CHOICES),
  sizeLists: z
    .array(
      z.strictObject({
        id,
        name: nameSchema,
        values: z.array(z.strictObject({ id, label: label(MAX_SIZE_LABEL_LENGTH, 'size'), retired: z.boolean() })).max(MAX_SIZE_VALUES),
      }),
    )
    .max(MAX_PRACTICE_SIZE_LISTS),
  occasions: z.array(tag).max(MAX_PRACTICE_TAGS),
  styles: z.array(tag).max(MAX_PRACTICE_TAGS),
  lowStockLimit: z.number().int().min(0).max(MAX_LOW_STOCK_LIMIT),
  products: z.array(product).max(MAX_PRACTICE_PRODUCTS),
  requests: z.array(request),
  offers: lenient(offerRecord),
  offerRequests: lenient(offerRequest),
  rateRequests: lenient(rateRequest),
});

/** The data if it is all usable, else null. */
export function readStored(value: unknown): PracticeProducts | null {
  const parsed = practice.safeParse(value);
  if (!parsed.success) return null;
  // Checked above; the cast only settles how optional fields are typed.
  const data = parsed.data as PracticeProducts;
  // Saved before photos could be practised (a copied real product, say): not publishable now, so a draft.
  for (const one of data.products) {
    if (one.state === 'published' && !publishable(one)) one.state = 'draft';
  }
  if (!holdsTogether(data)) return null;
  dropStrayOffers(data);
  return data;
}

/** Offers of something that is not there, or a second one for the same thing, are left out rather than failing the rest. */
function dropStrayOffers(data: PracticeProducts): void {
  const targets = new Set(
    data.products.flatMap((one) => [`product:${one.id}`, ...one.sizes.map((item) => `size:${item.id}`), ...one.pieces.map((item) => `piece:${item.id}`)]),
  );
  const keep = <T extends { type: string; targetId: string }>(list: T[]): T[] => {
    const seen = new Set<string>();
    return list.filter((item) => {
      const key = `${item.type}:${item.targetId}`;
      if (!targets.has(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  data.offers = keep<PracticeOffer>(data.offers);
  data.offerRequests = keep<PracticeOfferRequest>(data.offerRequests);
}
