import { catalogPieces, catalogProducts, catalogProductSizes, changeRequests } from '@argiva/db';
import { and, eq, sql } from 'drizzle-orm';
import type { Viewer } from '../auth/guard';
import {
  defaultDeps,
  inTransaction,
  mayAttempt,
  refuse,
  requireActor,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';

const exists = (table: typeof catalogProducts | typeof catalogProductSizes | typeof catalogPieces) =>
  sql`exists (select 1 from ${table} where ${table.id} = ${changeRequests.targetId})`;

/** The list leaves out a price or offer whose product, size or piece is gone. */
const listed = sql`case
  when ${changeRequests.targetType} in ('size_price', 'size_offer') then ${exists(catalogProductSizes)}
  when ${changeRequests.targetType} in ('piece_price', 'piece_offer') then ${exists(catalogPieces)}
  when ${changeRequests.targetType} = 'product_offer' then ${exists(catalogProducts)}
  else true
end`;

/** How many things wait for the Owner's decision, a batch counting as one; for the menu's badge. */
export async function countWaiting(viewer: Viewer, deps: PricingDeps = defaultDeps()): Promise<PricingResult<{ count: number }>> {
  if (!mayAttempt(viewer, 'pricing.approve')) return refuse('forbidden');
  return inTransaction<PricingResult<{ count: number }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'pricing.approve');
    const [row] = await tx
      .select({ count: sql<number>`count(distinct coalesce(${changeRequests.batchId}, ${changeRequests.id}))::int` })
      .from(changeRequests)
      .where(and(eq(changeRequests.status, 'pending'), listed));
    return { ok: true, count: row?.count ?? 0 };
  });
}
