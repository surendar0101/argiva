import { catalogPieces, catalogProductSizes, changeRequests, sizeValues, stockSettings } from '@argiva/db';
import {
  holdsStock,
  invalidTicks,
  mayClearPrice,
  mayEditDetails,
  pricedSizeTouched,
  takesSizeWeights,
} from '@argiva/domain';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { DEFAULT_LOW_STOCK_LIMIT, MAX_LOW_STOCK_LIMIT } from '../../lib/pricing-limits';
import { limitSchema, parseSizes, quantitySchema, type TickedSizes } from '../../lib/product-schema';
import { invalidLimitMessage, SIZE_PRICE_WAITING, SIZE_WEIGHTS_NOT_TAKEN, sizeInUseMessage } from '../../lib/refusal-messages';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditTransaction } from './audit';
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
  type PricingResult,
} from './pricing-shared';
import { findRow, type Row } from './product-reads';
import { bumpProduct, NO_PRICE, removeSizes, supersedePriceRequests, touchProduct } from './product-writes';

/**
 * A product's ticked sizes, the quantity of each and the overall low-stock limit. Ticking sizes is a
 * details change (see `mayEditDetails`); a quantity is a stock change, which every staff role may make
 * on a live product. Nothing here changes on an archived product. Only a calculator product counted by
 * size takes a weight per size; changing one unmakes that size's price, which was worked out from it.
 * So only the Owner can remove a priced size or change its weight, or the weight of one that a price is
 * waiting for.
 */

export interface SaveSizesInput {
  productId: string;
  /** The product's version. */
  expectedVersion: number;
  /** Every ticked size. A weight left out is cleared. */
  sizes: { sizeValueId: string | null; weightCentigrams?: number | null | undefined }[];
}

export interface SetQuantityInput {
  sizeId: string;
  /** The size's `version`. */
  expectedVersion: number;
  quantity: number;
}

type SizeRow = typeof catalogProductSizes.$inferSelect;
type Ticked = TickedSizes;

/**
 * Each ticked size must be of the product's list (or be the one size of a product without one), and
 * one not already ticked must not be retired. Returns the labels of the list's values.
 */
async function checkTicked(
  tx: AuditTransaction,
  sizeListId: string | null,
  ticked: Ticked,
  existing: SizeRow[],
): Promise<Map<string | null, string>> {
  const values = sizeListId ? await tx.select().from(sizeValues).where(eq(sizeValues.listId, sizeListId)) : null;
  const wrong = invalidTicks(
    values,
    ticked.map((size) => size.sizeValueId),
    existing.map((size) => size.sizeValueId),
  );
  if (wrong) stop('invalid_sizes');
  return new Map((values ?? []).map((value) => [value.id, value.label]));
}

/** A size holding stock or any piece, whatever its state, cannot be unticked. */
async function checkRemovable(tx: AuditTransaction, removed: SizeRow[], labels: Map<string | null, string>): Promise<void> {
  if (!removed.length) return;
  const held = await tx
    .select({ sizeId: catalogPieces.sizeId })
    .from(catalogPieces)
    .where(inArray(catalogPieces.sizeId, removed.map((row) => row.id)));
  const used = holdsStock(removed, new Set(held.map((piece) => piece.sizeId)));
  if (used) stop('size_in_use', sizeInUseMessage(labels.get(used.sizeValueId)));
}

/** Every priced size stays ticked, with the weight it has. */
function checkPricesKept(existing: SizeRow[], ticked: Ticked): void {
  const touched = pricedSizeTouched(
    existing.map((size) => ({ ...size, priced: size.priceInput !== null })),
    ticked.map((size) => ({ sizeValueId: size.sizeValueId, weightCentigrams: size.weightCentigrams ?? null })),
  );
  if (touched) stop('price_protected');
}

/** No size whose weight changes has a price waiting that was worked out from the old one. */
async function checkNoPriceAsked(tx: AuditTransaction, existing: SizeRow[], ticked: Ticked): Promise<void> {
  const reweighed = existing.filter((size) =>
    ticked.some((next) => next.sizeValueId === size.sizeValueId && next.weightCentigrams !== size.weightCentigrams),
  );
  if (!reweighed.length) return;
  const waiting = await tx.$count(
    changeRequests,
    and(
      eq(changeRequests.targetType, 'size_price'),
      eq(changeRequests.status, 'pending'),
      inArray(changeRequests.targetId, reweighed.map((size) => size.id)),
    ),
  );
  if (waiting) stop('price_protected', SIZE_PRICE_WAITING);
}

/** The final amounts of the prices these sizes have, for the audit row. */
const pricesForAudit = (rows: SizeRow[]) =>
  JSON.stringify(
    rows
      .filter((row) => row.priceInput !== null)
      .map((row) => ({ sizeValueId: row.sizeValueId, finalPaise: row.priceFinalPaise })),
  );

/** Saves a size's new weight. On a calculator product its price and any price waiting for it are set aside. */
async function reweigh(
  tx: AuditTransaction,
  size: SizeRow,
  weightCentigrams: number | null,
  calculator: boolean,
  actorId: string,
): Promise<void> {
  if (calculator) await supersedePriceRequests(tx, 'size_price', [size.id], actorId);
  const [updated] = await tx
    .update(catalogProductSizes)
    .set({
      weightCentigrams,
      version: sql`${catalogProductSizes.version} + 1`,
      ...(calculator && size.priceInput !== null
        ? { ...NO_PRICE, priceVersion: sql`${catalogProductSizes.priceVersion} + 1` }
        : {}),
    })
    .where(and(eq(catalogProductSizes.id, size.id), eq(catalogProductSizes.version, size.version)))
    .returning({ id: catalogProductSizes.id });
  if (!updated) stop('stale');
}

const sizesForAudit = (rows: { sizeValueId: string | null; weightCentigrams?: number | null | undefined }[]) =>
  JSON.stringify(
    rows
      .map((row) => ({ sizeValueId: row.sizeValueId, weightCentigrams: row.weightCentigrams ?? null }))
      .sort((a, b) => String(a.sizeValueId).localeCompare(String(b.sizeValueId))),
  );

/** The ticked sizes against the product's list and how it is priced. Returns the labels of the list's values. */
export async function checkTickedSizes(
  tx: AuditTransaction,
  product: Row,
  ticked: Ticked,
  existing: SizeRow[],
): Promise<Map<string | null, string>> {
  const labels = await checkTicked(tx, product.sizeListId, ticked, existing);
  if (!takesSizeWeights(product.method, product.tracking) && ticked.some((size) => size.weightCentigrams !== null)) {
    stop('invalid_item_weight', SIZE_WEIGHTS_NOT_TAKEN);
  }
  return labels;
}

/**
 * Makes the size rows match `ticked`, after `checkTickedSizes`, inside the caller's transaction, which
 * holds the pricing lock. The caller bumps the product's version and records it (`recordSizesSaved`).
 * Returns the rows removed and those whose price a new weight cleared.
 */
export async function changeSizes(
  tx: AuditTransaction,
  actor: { id: string; role: string },
  product: Row,
  existing: SizeRow[],
  ticked: Ticked,
  labels: Map<string | null, string>,
): Promise<{ removed: SizeRow[]; cleared: SizeRow[] }> {
  const calculator = product.method === 'calculator';
  const removed = existing.filter((size) => !ticked.some((next) => next.sizeValueId === size.sizeValueId));
  await checkRemovable(tx, removed, labels);
  if (!mayClearPrice(actor.role)) {
    checkPricesKept(existing, ticked);
    if (calculator) await checkNoPriceAsked(tx, existing, ticked);
  }
  await removeSizes(tx, removed.map((size) => size.id), actor.id);
  const cleared: SizeRow[] = [];
  for (const next of ticked) {
    const current = existing.find((size) => size.sizeValueId === next.sizeValueId);
    if (!current) {
      await tx.insert(catalogProductSizes).values({ ...next, productId: product.id });
    } else if (current.weightCentigrams !== next.weightCentigrams) {
      await reweigh(tx, current, next.weightCentigrams, calculator, actor.id);
      if (calculator) cleared.push(current);
    }
  }
  return { removed, cleared };
}

export async function recordSizesSaved(
  tx: AuditTransaction,
  actorId: string,
  productId: string,
  version: number,
  change: { from: SizeRow[]; to: { sizeValueId: string | null; weightCentigrams: number | null }[]; removed: SizeRow[]; cleared: SizeRow[] },
): Promise<void> {
  await recordAudit(tx, {
    userId: actorId,
    action: 'stock.sizes_saved',
    entityType: 'product',
    entityId: productId,
    details: {
      version,
      removedSizes: change.removed.length,
      removedPrices: pricesForAudit(change.removed),
      clearedPrices: pricesForAudit(change.cleared),
      from: sizesForAudit(change.from),
      to: sizesForAudit(change.to),
    },
  });
}

/** Whether two sets of sizes are the same ticks with the same weights. */
export const sameSizes = (a: Ticked | SizeRow[], b: Ticked | SizeRow[]): boolean => sizesForAudit(a) === sizesForAudit(b);

export async function saveSizes(
  viewer: Viewer,
  input: SaveSizesInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ version: number }>> {
  type Saved = PricingResult<{ version: number }>;
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const { productId, expectedVersion } = input;
  if (!isId(productId)) return refuse('not_found');
  if (!Number.isSafeInteger(expectedVersion)) return refuse('invalid_details');
  const parsed = parseSizes(input.sizes);
  if (!parsed.ok) return parsed;
  const ticked = parsed.sizes;

  return inTransaction<Saved>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.edit');
    await takePricingLock(tx);
    const row = await findRow(tx, productId);
    if (row.state === 'archived') stop('archived');
    if (!mayEditDetails(actor.role, row.state)) stop('forbidden');
    if (row.version !== expectedVersion) stop('stale');
    const existing = await tx.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, productId));
    const labels = await checkTickedSizes(tx, row, ticked, existing);
    if (sameSizes(existing, ticked)) stop('nothing_changed');

    const { removed, cleared } = await changeSizes(tx, actor, row, existing, ticked, labels);
    const version = await bumpProduct(tx, row, {}, actor.id);
    await recordSizesSaved(tx, actor.id, productId, version, { from: existing, to: ticked, removed, cleared });
    return { ok: true, version };
  });
}

export async function setQuantity(
  viewer: Viewer,
  input: SetQuantityInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ version: number }>> {
  type Saved = PricingResult<{ version: number }>;
  if (!mayAttempt(viewer, 'stock.edit')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const { sizeId, expectedVersion } = input;
  if (!isId(sizeId)) return refuse('not_found');
  if (!Number.isSafeInteger(expectedVersion)) return refuse('invalid_details');
  const quantity = quantitySchema.safeParse(input.quantity);
  if (!quantity.success) return refuse('invalid_quantity');

  return inTransaction<Saved>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'stock.edit');
    await takePricingLock(tx);
    const [size] = await tx.select().from(catalogProductSizes).where(eq(catalogProductSizes.id, sizeId));
    if (!size) stop('not_found');
    const product = await findRow(tx, size.productId);
    return { ok: true, version: await changeQuantity(tx, actor.id, product, size, expectedVersion, quantity.data) };
  });
}

/**
 * One size's new quantity, inside the caller's transaction, which holds the pricing lock. Returns the
 * size's new version.
 */
export async function changeQuantity(
  tx: AuditTransaction,
  actorId: string,
  product: Row,
  size: SizeRow,
  expectedVersion: number,
  quantity: number,
): Promise<number> {
  if (product.state === 'archived') stop('archived');
  if (product.tracking !== 'count') stop('wrong_tracking');
  if (size.version !== expectedVersion) stop('stale');
  if (size.quantity === quantity) stop('nothing_changed');
  const [updated] = await tx
    .update(catalogProductSizes)
    .set({ quantity, version: sql`${catalogProductSizes.version} + 1` })
    .where(and(eq(catalogProductSizes.id, size.id), eq(catalogProductSizes.version, expectedVersion)))
    .returning({ version: catalogProductSizes.version });
  if (!updated) stop('stale');
  await touchProduct(tx, size.productId, actorId);
  await recordAudit(tx, {
    userId: actorId,
    action: 'stock.quantity_changed',
    entityType: 'product_size',
    entityId: size.id,
    details: { productId: size.productId, version: updated.version, from: size.quantity, to: quantity },
  });
  return updated.version;
}

const SETTINGS_ID = 1;

export async function getLowStockLimit(viewer: Viewer, deps: PricingDeps = defaultDeps()): Promise<PricingResult<{ limit: number }>> {
  if (!mayAttempt(viewer, 'products.view')) return refuse('forbidden');
  return inTransaction<PricingResult<{ limit: number }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.view');
    const [current] = await tx.select().from(stockSettings).where(eq(stockSettings.id, SETTINGS_ID));
    return { ok: true, limit: current?.lowStockLimit ?? DEFAULT_LOW_STOCK_LIMIT };
  });
}

/** The overall limit, used by products without their own. It has no version: the later save wins. */
export async function saveLowStockLimit(
  viewer: Viewer,
  input: { limit: number },
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult> {
  if (!mayAttempt(viewer, 'lists.manage')) return refuse('forbidden');
  const limit = limitSchema.safeParse(input?.limit);
  if (!limit.success) return refuse('invalid_limit', invalidLimitMessage(MAX_LOW_STOCK_LIMIT));

  return inTransaction<PricingResult>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'lists.manage');
    await takePricingLock(tx);
    const [current] = await tx.select().from(stockSettings).where(eq(stockSettings.id, SETTINGS_ID));
    if (current?.lowStockLimit === limit.data) stop('nothing_changed');
    await tx
      .insert(stockSettings)
      .values({ id: SETTINGS_ID, lowStockLimit: limit.data })
      .onConflictDoUpdate({ target: stockSettings.id, set: { lowStockLimit: limit.data } });
    await recordAudit(tx, {
      userId: actor.id,
      action: 'stock.settings_saved',
      entityType: 'stock_settings',
      entityId: String(SETTINGS_ID),
      details: { from: current?.lowStockLimit ?? null, to: limit.data },
    });
    return { ok: true };
  });
}
