import { catalogProducts, catalogProductSizes, categories } from '@argiva/db';
import { can, changeMode } from '@argiva/domain';
import { and, desc, eq, isNotNull, ne, sql } from 'drizzle-orm';
import { priceMark } from '../../lib/price-mark';
import { createHash } from 'node:crypto';
import { MAX_SIZE_VALUES } from '../../lib/pricing-limits';
import { parseSizes, quantitySchema, typedPriceSchema, type ProductDraft } from '../../lib/product-schema';
import type { Viewer } from '../auth/guard';
import { once } from './once';
import { loadTarget } from './price-target';
import { savePriceIn } from './prices';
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
  type PricingResult,
} from './pricing-shared';
import { parseDraft } from './product-draft';
import { findRow } from './product-reads';
import { bumpProduct } from './product-writes';
import { freeCode, insertDraft } from './products';
import { changeQuantity, changeSizes, checkTickedSizes, recordSizesSaved } from './stock';

/**
 * Quick add: a new draft with its sizes, stock and prices, all or nothing, by the same checks and
 * writes as making each on its own. It never publishes. Also the two things its sheet asks first.
 */

export interface QuickAddInput {
  /** New for each sheet; a retry sends it again (once.ts). */
  token: string;
  /** A blank `code` takes the next free one of the category. */
  details: ProductDraft;
  /** The ticked sizes; `sizeValueId` is null for the one size of a product without a size list. */
  sizes: { sizeValueId: string | null; quantity: number; weightCentigrams?: number | null | undefined }[];
  /** Typed prices, each of one of `sizes`. */
  prices: { sizeValueId: string | null; paise: number }[];
}

/** `prices` is the `priceMark` of what was saved, for Publish to match. */
export type QuickAdded = { id: string; version: number; code: string; prices: string };

/** Stands in for a blank code while the rest of the draft is read. */
const NO_CODE = 'BLANK';

function readParts(input: QuickAddInput) {
  const { sizes, prices } = input;
  if (!Array.isArray(sizes) || !Array.isArray(prices) || prices.length > MAX_SIZE_VALUES) return refuse('invalid_sizes');
  if (sizes.some((size) => !size || typeof size !== 'object') || prices.some((price) => !price || typeof price !== 'object')) {
    return refuse('invalid_sizes');
  }
  const ticked = parseSizes(sizes);
  if (!ticked.ok) return ticked;
  const wanted = [];
  for (const [index, size] of ticked.sizes.entries()) {
    const quantity = quantitySchema.safeParse(sizes[index]!.quantity);
    if (!quantity.success) return refuse('invalid_quantity');
    wanted.push({ ...size, quantity: quantity.data });
  }
  const priced = [];
  for (const price of prices) {
    const typed = typedPriceSchema.safeParse(price.paise);
    if (!typed.success || typed.data === undefined) return refuse('invalid_price');
    const sizeValueId = typeof price.sizeValueId === 'string' ? price.sizeValueId.toLowerCase() : price.sizeValueId;
    if (!wanted.some((size) => size.sizeValueId === sizeValueId)) return refuse('invalid_sizes');
    priced.push({ sizeValueId, paise: typed.data });
  }
  if (new Set(priced.map((price) => price.sizeValueId)).size !== priced.length) return refuse('invalid_sizes');
  return { ok: true as const, sizes: wanted, prices: priced };
}

export async function quickAdd(
  viewer: Viewer,
  input: QuickAddInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<QuickAdded>> {
  type Result = PricingResult<QuickAdded>;
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  if (!input || typeof input !== 'object' || !isId(input.token)) return refuse('invalid_details');
  const blankCode = typeof input.details?.code === 'string' && !input.details.code.trim();
  const parsed = parseDraft(blankCode ? { ...input.details, code: NO_CODE } : input.details);
  if (!parsed.ok) return parsed;
  const parts = readParts(input);
  if (!parts.ok) return parts;
  const { sizes, prices } = parts;
  const details = blankCode ? { ...parsed.details, code: '' } : parsed.details;
  const sent = written({ details, sizes, prices });
  if (sent === null) return refuse('invalid_details');
  // The token stands for this product; with anything else it is refused.
  const content = createHash('sha256').update(sent).digest('hex');

  return inTransaction<Result>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.edit');
    await takePricingLock(tx);
    const added = await once(tx, { token: input.token, userId: actor.id, action: `product.quick_add:${content}` }, async () => {
      const mode = changeMode(actor.role);
      if (prices.length && (!can(actor.role, 'products.price') || mode === 'none')) stop('forbidden');
      if (sizes.some((size) => size.quantity > 0) && !can(actor.role, 'stock.edit')) stop('forbidden');
      let code = details.code;
      if (blankCode) {
        const [category] = await tx.select({ name: categories.name }).from(categories).where(eq(categories.id, details.categoryId));
        if (!category) stop('invalid_category');
        code = await freeCode(tx, category.name);
      }
      const created = await insertDraft(tx, actor, { ...details, code });
      let version = created.version;
      if (sizes.length) {
        const product = await findRow(tx, created.id);
        const ticked = sizes.map(({ sizeValueId, weightCentigrams }) => ({ sizeValueId, weightCentigrams }));
        const labels = await checkTickedSizes(tx, product, ticked, []);
        const change = await changeSizes(tx, actor, product, [], ticked, labels);
        version = await bumpProduct(tx, product, {}, actor.id);
        await recordSizesSaved(tx, actor.id, created.id, version, { from: [], to: ticked, ...change });
        const rows = await tx.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, created.id));
        const rowOf = (sizeValueId: string | null) => rows.find((row) => row.sizeValueId === sizeValueId)!;
        for (const size of sizes) {
          if (!size.quantity) continue;
          const row = rowOf(size.sizeValueId);
          await changeQuantity(tx, actor.id, product, row, row.version, size.quantity);
        }
        // `mode` is never 'none' when there are prices (checked above).
        for (const price of prices) {
          const loaded = await loadTarget(tx, { type: 'size', id: rowOf(price.sizeValueId).id });
          await savePriceIn(tx, { id: actor.id, mode: mode as 'apply' | 'request' }, loaded, loaded.priceVersion, price.paise);
        }
      }
      const saved = await tx.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, created.id));
      return { id: created.id, version, code, prices: priceMark(saved.map((size) => ({ ...size, priced: size.priceInput !== null }))) };
    });
    return { ok: true, ...added };
  });
}

/** The care instructions of the newest product of the category that has some and is not archived. */
export async function careFromLast(
  viewer: Viewer,
  categoryId: string,
  deps: PricingDeps = defaultDeps(),
): Promise<{ care: string; from: string } | null> {
  if (!mayAttempt(viewer, 'products.edit') || !isId(categoryId)) return null;
  const result = await inTransaction<PricingResult<{ found: { care: string; from: string } | null }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.edit');
    const [last] = await tx
      .select({ care: catalogProducts.careInstructions, from: catalogProducts.name })
      .from(catalogProducts)
      .where(
        and(
          eq(catalogProducts.categoryId, categoryId),
          ne(catalogProducts.state, 'archived'),
          isNotNull(catalogProducts.careInstructions),
        ),
      )
      .orderBy(desc(catalogProducts.createdAt), desc(catalogProducts.id))
      .limit(1);
    return { ok: true, found: last ? { care: last.care!, from: last.from } : null };
  });
  return result.ok ? result.found : null;
}

/** Whether a product has this code already. A hint while typing: saving checks it again. */
export async function codeTaken(viewer: Viewer, code: string, deps: PricingDeps = defaultDeps()): Promise<boolean> {
  if (!mayAttempt(viewer, 'products.edit') || typeof code !== 'string' || !code.trim()) return false;
  const result = await inTransaction<PricingResult<{ taken: boolean }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.edit');
    const [clash] = await tx
      .select({ id: catalogProducts.id })
      .from(catalogProducts)
      .where(eq(sql`upper(${catalogProducts.code})`, code.trim().toUpperCase()))
      .limit(1);
    return { ok: true, taken: clash !== undefined };
  });
  return result.ok && result.taken;
}
