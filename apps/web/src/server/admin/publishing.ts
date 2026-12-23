import { getConfig } from '@argiva/config';
import { catalogPhotos, catalogPieces, catalogProductSizes, categories, silverCategories } from '@argiva/db';
import { missingForPublishing, type PublishView } from '@argiva/domain';
import { and, eq } from 'drizzle-orm';
import { notReadyMessage, PUBLISH_CATEGORY_DEACTIVATED, PUBLISH_SILVER_DEACTIVATED } from '../../lib/refusal-messages';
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
import { detailsOf, findRow, type Row } from './product-reads';
import type { ProductTarget } from './products';
import { bumpProduct } from './product-writes';

/**
 * Publishing and unpublishing (`products.manage`). What publishing requires is
 * `missingForPublishing`; keeping it while published is up to products.ts and photos.ts. The shop
 * does not read these products yet, so nothing shoppers see changes.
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

/** A deactivated category unpublishes nothing, but nothing new is published with one. */
async function checkCategoriesActive(tx: AuditTransaction, row: Row): Promise<void> {
  const [category] = await tx.select({ active: categories.isActive }).from(categories).where(eq(categories.id, row.categoryId));
  if (!category!.active) stop('invalid_category', PUBLISH_CATEGORY_DEACTIVATED);
  if (!row.silverCategoryId) return;
  const [silver] = await tx
    .select({ active: silverCategories.active })
    .from(silverCategories)
    .where(eq(silverCategories.id, row.silverCategoryId));
  if (!silver!.active) stop('invalid_silver_category', PUBLISH_SILVER_DEACTIVATED);
}

/** On the live site, a product with a sample photo (its own or a piece's) is not published. */
async function checkNoSamplePhotos(tx: AuditTransaction, row: Row): Promise<void> {
  const [sample] = await tx
    .select({ id: catalogPhotos.id })
    .from(catalogPhotos)
    .where(and(eq(catalogPhotos.productId, row.id), eq(catalogPhotos.sample, true)))
    .limit(1);
  if (sample) stop('sample_photo');
}

async function setPublished(viewer: Viewer, target: ProductTarget, publish: boolean, deps: PricingDeps): Promise<Saved> {
  if (!mayAttempt(viewer, 'products.manage')) return refuse('forbidden');
  if (!target || typeof target !== 'object') return refuse('invalid_details');
  const { id, expectedVersion } = target;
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
      await checkCategoriesActive(tx, row);
      const missing = missingForPublishing(await publishViewOf(tx, row));
      if (missing.length) stop('not_ready', notReadyMessage(missing));
      if (deps.production ?? getConfig().appEnv === 'production') await checkNoSamplePhotos(tx, row);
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

export function publishProduct(viewer: Viewer, target: ProductTarget, deps: PricingDeps = defaultDeps()): Promise<Saved> {
  return setPublished(viewer, target, true, deps);
}

export function unpublishProduct(viewer: Viewer, target: ProductTarget, deps: PricingDeps = defaultDeps()): Promise<Saved> {
  return setPublished(viewer, target, false, deps);
}
