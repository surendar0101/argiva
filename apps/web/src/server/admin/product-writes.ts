import { catalogProducts, catalogProductSizes, changeRequests, type ChangeTargetType } from '@argiva/db';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { AuditTransaction } from './audit';
import { auditSuperseded, stop } from './pricing-shared';
import type { Row } from './product-reads';

/** Writes to products and their parts that several files share. Each runs in the caller's transaction. */

/** Goes up one version, only from the version that was read, and records who made the change. */
export async function bumpProduct(
  tx: AuditTransaction,
  row: Row,
  // `archivedAt` may be the database's own clock.
  changes: Omit<Partial<typeof catalogProducts.$inferInsert>, 'archivedAt'> & { archivedAt?: SQL | null },
  actorId: string,
): Promise<number> {
  const [updated] = await tx
    .update(catalogProducts)
    .set({ ...changes, version: sql`${catalogProducts.version} + 1`, updatedAt: sql`now()`, updatedBy: actorId })
    .where(and(eq(catalogProducts.id, row.id), eq(catalogProducts.version, row.version)))
    .returning({ version: catalogProducts.version });
  if (!updated) stop('stale');
  return updated.version;
}

/**
 * Records who last changed a product, and when, after a change to one of its prices, offers,
 * quantities or pieces that leaves the product row alone. The version stays, so nobody's open form
 * becomes out of date. The caller holds the pricing lock, as for every other write to the row.
 *
 * Changes that reprice many products at once (a silver rate, charges, GST or settings, publishing a
 * price review) do not call this: it would put them all at the top of the list and bury what people
 * were working on. The same goes for approving requests for several products in one go, because a
 * Manager's price review arrives as many requests; approving requests for one product does call it.
 */
export async function touchProduct(tx: AuditTransaction, productId: string, actorId: string): Promise<void> {
  await tx.update(catalogProducts).set({ updatedAt: sql`now()`, updatedBy: actorId }).where(eq(catalogProducts.id, productId));
}

/**
 * Sets aside the requests (prices or offers) still waiting for these sizes, pieces or products, and
 * records that. Returns how many it set aside.
 */
export async function supersedePriceRequests(
  tx: AuditTransaction,
  targetType: ChangeTargetType,
  ids: string[],
  actorId: string,
): Promise<number> {
  if (!ids.length) return 0;
  const superseded = await tx
    .update(changeRequests)
    .set({ status: 'superseded', decidedAt: sql`now()` })
    .where(and(eq(changeRequests.targetType, targetType), inArray(changeRequests.targetId, ids), eq(changeRequests.status, 'pending')))
    .returning({ id: changeRequests.id, itemId: changeRequests.targetId });
  for (const request of superseded) {
    await auditSuperseded(tx, [request.id], actorId, { replacedBy: null, targetType, itemId: request.itemId });
  }
  return superseded.length;
}

/** The columns of a size or piece with no saved price. */
export const NO_PRICE = {
  priceBeforeGstPaise: null,
  priceFinalPaise: null,
  priceHandSet: null,
  priceInput: null,
  pricedBy: null,
  pricedAt: null,
};

/** Removes empty size rows, and any price still waiting for them. */
export async function removeSizes(tx: AuditTransaction, ids: string[], actorId: string): Promise<void> {
  if (!ids.length) return;
  await supersedePriceRequests(tx, 'size_price', ids, actorId);
  await supersedePriceRequests(tx, 'size_offer', ids, actorId);
  await tx.delete(catalogProductSizes).where(inArray(catalogProductSizes.id, ids));
}
