import { getConfig } from '@argiva/config';
import { catalogPhotos, catalogPieces, catalogProductSizes, categories, silverCategories } from '@argiva/db';
import { missingForPublishing, type PublishView } from '@argiva/domain';
import { and, eq } from 'drizzle-orm';
import { priceMark } from '../../lib/price-mark';
import { notReadyMessage, PRICES_CHANGED, PUBLISH_CATEGORY_DEACTIVATED, PUBLISH_SILVER_DEACTIVATED } from '../../lib/refusal-messages';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditTransaction } from './audit';
import {
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  refuse,
  Refused,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingRefusal,
  type PricingResult,
} from './pricing-shared';
import { detailsOf, findRow, type Row } from './product-reads';
import type { ProductTarget } from './products';
import { readFor, type Reader } from './read';
import { bumpProduct } from './product-writes';

/**
 * Publishing and unpublishing (`products.manage`). What publishing requires is
 * `missingForPublishing`; keeping it while published is up to products.ts and photos.ts. The shop
 * reads the published ones (lib/catalog.ts), so what is done here changes what shoppers see.
 */

type Saved = PricingResult<{ id: string; version: number }>;

async function publishViewOf(tx: AuditTransaction, row: Row): Promise<PublishView> {
  const photos = await tx.select({ pieceId: catalogPhotos.pieceId }).from(catalogPhotos).where(eq(catalogPhotos.productId, row.id));
  const sizes = await tx
    .select({ price: catalogProductSizes.priceInput })
    .from(catalogProductSizes)
    .where(eq(catalogProductSizes.productId, row.id));
  const pieces = await tx.select({ state: catalogPieces.state }).from(catalogPieces).where(eq(catalogPieces.productId, row.id));
  return { ...(await detailsOf(tx, row)), photos, sizes, pieces };
}

/** What, besides a missing item, stands between a product and going live. */
export type GoLiveBlocker = 'category_off' | 'silver_retired' | 'sample_photo';

async function categoryOff(tx: Reader, row: Row): Promise<boolean> {
  const [category] = await tx.select({ active: categories.isActive }).from(categories).where(eq(categories.id, row.categoryId));
  return !category!.active;
}

async function silverRetired(tx: Reader, row: Row): Promise<boolean> {
  if (!row.silverCategoryId) return false;
  const [silver] = await tx
    .select({ active: silverCategories.active })
    .from(silverCategories)
    .where(eq(silverCategories.id, row.silverCategoryId));
  return !silver!.active;
}

/** On the live site, a sample photo (the product's own or a piece's) keeps it from going live. */
async function sampleInTheWay(tx: Reader, row: Row, deps: PricingDeps): Promise<boolean> {
  if (!(deps.production ?? getConfig().appEnv === 'production')) return false;
  const [sample] = await tx
    .select({ id: catalogPhotos.id })
    .from(catalogPhotos)
    .where(and(eq(catalogPhotos.productId, row.id), eq(catalogPhotos.sample, true)))
    .limit(1);
  return Boolean(sample);
}

/** Every reason `goLiveProblem` would refuse for, besides missing items, for the preview to tell. */
export async function goLiveBlockers(tx: Reader, row: Row, deps: PricingDeps): Promise<GoLiveBlocker[]> {
  const found: GoLiveBlocker[] = [];
  if (await categoryOff(tx, row)) found.push('category_off');
  if (await silverRetired(tx, row)) found.push('silver_retired');
  if (await sampleInTheWay(tx, row, deps)) found.push('sample_photo');
  return found;
}

/** The same, for the product page to say before Publish is pressed. None where it cannot be read. */
export function getGoLiveBlockers(viewer: Viewer, id: string, deps: PricingDeps = defaultDeps()): Promise<GoLiveBlocker[]> {
  return readFor<GoLiveBlocker[] | PricingRefusal>(deps, viewer, 'products.view', async (db) =>
    goLiveBlockers(db, await findRow(db, id), deps),
  ).then((found) => (Array.isArray(found) ? found : []));
}

/**
 * Why a product may not go live, or null when it may. Publish and Undo of Archive both ask this. A
 * deactivated category unpublishes nothing, but nothing new goes live with one. On the live site,
 * nothing with a sample photo (its own or a piece's) goes live.
 */
export async function goLiveProblem(tx: AuditTransaction, row: Row, deps: PricingDeps): Promise<PricingRefusal | null> {
  if (await categoryOff(tx, row)) return refuse('invalid_category', PUBLISH_CATEGORY_DEACTIVATED);
  if (await silverRetired(tx, row)) return refuse('invalid_silver_category', PUBLISH_SILVER_DEACTIVATED);
  const missing = missingForPublishing(await publishViewOf(tx, row));
  if (missing.length) return refuse('not_ready', notReadyMessage(missing));
  if (await sampleInTheWay(tx, row, deps)) return refuse('sample_photo');
  return null;
}

/** The prices as they are, to compare with those the publisher saw. */
async function pricesNow(tx: AuditTransaction, productId: string): Promise<string> {
  const sizes = await tx
    .select({ id: catalogProductSizes.id, priceVersion: catalogProductSizes.priceVersion, price: catalogProductSizes.priceInput })
    .from(catalogProductSizes)
    .where(eq(catalogProductSizes.productId, productId));
  const pieces = await tx
    .select({ id: catalogPieces.id, priceVersion: catalogPieces.priceVersion, price: catalogPieces.priceInput })
    .from(catalogPieces)
    .where(eq(catalogPieces.productId, productId));
  return priceMark([...sizes, ...pieces].map((item) => ({ ...item, priced: item.price !== null })));
}

/** `seenPrices` is the `priceMark` of what the person publishing was looking at; the page always sends it. */
export type PublishTarget = ProductTarget & { seenPrices?: string | undefined };

async function setPublished(viewer: Viewer, target: PublishTarget, publish: boolean, deps: PricingDeps): Promise<Saved> {
  if (!mayAttempt(viewer, 'products.manage')) return refuse('forbidden');
  if (!target || typeof target !== 'object') return refuse('invalid_details');
  const { id, expectedVersion, seenPrices } = target;
  if (!isId(id)) return refuse('not_found');
  if (!Number.isSafeInteger(expectedVersion)) return refuse('invalid_details');
  return inTransaction<Saved>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.manage');
    await takePricingLock(tx);
    const row = await findRow(tx, id);
    if (row.state === 'archived') stop('archived');
    if (row.version !== expectedVersion) stop('stale');
    if ((row.state === 'published') === publish) stop('nothing_changed');
    if (publish) {
      const problem = await goLiveProblem(tx, row, deps);
      if (problem) throw new Refused(problem);
      // A new price leaves the product's version alone, so it is checked by itself.
      if (seenPrices !== undefined && seenPrices !== (await pricesNow(tx, id))) stop('stale', PRICES_CHANGED);
    }
    const changes = {
      state: publish ? ('published' as const) : ('draft' as const),
      publishedAt: publish ? new Date() : null,
      publishedBy: publish ? actor.id : null,
    };
    const version = await bumpProduct(tx, row, changes, actor.id);
    await recordAudit(tx, {
      userId: actor.id,
      action: publish ? 'product.published' : 'product.unpublished',
      entityType: 'product',
      entityId: id,
      details: { version },
    });
    return { ok: true, id, version };
  });
}

export function publishProduct(viewer: Viewer, target: PublishTarget, deps: PricingDeps = defaultDeps()): Promise<Saved> {
  return setPublished(viewer, target, true, deps);
}

export function unpublishProduct(viewer: Viewer, target: ProductTarget, deps: PricingDeps = defaultDeps()): Promise<Saved> {
  return setPublished(viewer, target, false, deps);
}
