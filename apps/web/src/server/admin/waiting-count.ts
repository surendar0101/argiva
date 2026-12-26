import { changeRequests } from '@argiva/db';
import { eq, sql } from 'drizzle-orm';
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

/** How many things wait for the Owner's decision, a batch counting as one; for the menu's badge. */
export async function countWaiting(viewer: Viewer, deps: PricingDeps = defaultDeps()): Promise<PricingResult<{ count: number }>> {
  if (!mayAttempt(viewer, 'pricing.approve')) return refuse('forbidden');
  return inTransaction<PricingResult<{ count: number }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'pricing.approve');
    const [row] = await tx
      .select({ count: sql<number>`count(distinct coalesce(${changeRequests.batchId}, ${changeRequests.id}))::int` })
      .from(changeRequests)
      .where(eq(changeRequests.status, 'pending'));
    return { ok: true, count: row?.count ?? 0 };
  });
}
