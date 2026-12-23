import { catalogProducts, catalogProductSizes, changeRequests, type ChangeTargetType } from '@argiva/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { AuditTransaction } from './audit';
import { auditSuperseded, stop } from './pricing-shared';
import type { Row } from './product-reads';

/** Writes that products.ts, stock.ts and pieces.ts share. Each runs in the caller's transaction. */

/** Goes up one version, only from the version that was read, and records who made the change. */
export async function bumpProduct(
  tx: AuditTransaction,
  row: Row,
  changes: Partial<typeof catalogProducts.$inferInsert>,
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

/** Sets aside the requests (prices or offers) still waiting for these sizes, pieces or products, and records that. */
export async function supersedePriceRequests(
  tx: AuditTransaction,
  targetType: ChangeTargetType,
  ids: string[],
  actorId: string,
): Promise<void> {
  if (!ids.length) return;
  const superseded = await tx
    .update(changeRequests)
    .set({ status: 'superseded', decidedAt: sql`now()` })
    .where(and(eq(changeRequests.targetType, targetType), inArray(changeRequests.targetId, ids), eq(changeRequests.status, 'pending')))
    .returning({ id: changeRequests.id, itemId: changeRequests.targetId });
  for (const request of superseded) {
    await auditSuperseded(tx, [request.id], actorId, { replacedBy: null, targetType, itemId: request.itemId });
  }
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
