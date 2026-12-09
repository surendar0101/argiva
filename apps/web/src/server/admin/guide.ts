/**
 * The getting-started guide: what the signed-in person has already done, and whether they skipped
 * it. A person can only read and change their own; nothing about who they are comes from a form.
 * Whether someone has tried the playground is not here: the playground sends nothing to the server.
 */
import { catalogPhotos, catalogProducts, changeRequests, pricingSettings, silverCategories, users } from '@argiva/db';
import { can, changeMode, type AdminRole } from '@argiva/domain';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Viewer } from '../auth/guard';
import { defaultDeps, inTransaction, mayAttempt, refuse, requireActor, type PricingDeps, type PricingResult } from './pricing-shared';
import { ADMIN_ROLES } from './staff';

export interface GuideData {
  /** The stored role, which decides the steps. */
  role: AdminRole;
  dismissed: boolean;
  /** Null when the role has no such step. */
  categoryDone: boolean | null;
  /** Null when the role has no such step. */
  roundingDone: boolean | null;
  /** Null when the role has no such step. Done once the shop has any product. */
  productDone: boolean | null;
  /** Null when the role has no such step. Done once any product has a photo. */
  photoDone: boolean | null;
  /** Null when the role has no such step. Done once any product has been published. */
  publishDone: boolean | null;
}

export async function readGuide(viewer: Viewer, deps: PricingDeps = defaultDeps()): Promise<PricingResult<{ guide: GuideData }>> {
  if (!mayAttempt(viewer, 'pricing.view')) return refuse('forbidden');
  return inTransaction<PricingResult<{ guide: GuideData }>>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'pricing.view');
    const [me] = await tx.select({ dismissedAt: users.guideDismissedAt }).from(users).where(eq(users.id, actor.id));
    let categoryDone: boolean | null = null;
    if (changeMode(actor.role) === 'apply') {
      // Their changes apply at once: the step is done when any silver category exists.
      categoryDone = (await tx.select({ id: silverCategories.id }).from(silverCategories).limit(1)).length > 0;
    } else if (changeMode(actor.role) === 'request') {
      // Their changes are requests: done when they have sent one for a category themselves.
      const sent = await tx
        .select({ id: changeRequests.id })
        .from(changeRequests)
        .where(and(eq(changeRequests.targetType, 'silver_category'), eq(changeRequests.requestedBy, actor.id)))
        .limit(1);
      categoryDone = sent.length > 0;
    }
    // Saving the settings screen always saves the rounding rule; there is no row until then.
    const roundingDone = can(actor.role, 'settings.edit')
      ? (await tx.select({ id: pricingSettings.id }).from(pricingSettings).limit(1)).length > 0
      : null;
    const productDone = can(actor.role, 'products.edit')
      ? (await tx.select({ id: catalogProducts.id }).from(catalogProducts).limit(1)).length > 0
      : null;
    const photoDone = can(actor.role, 'products.edit')
      ? (await tx.select({ id: catalogPhotos.id }).from(catalogPhotos).limit(1)).length > 0
      : null;
    const publishDone = can(actor.role, 'products.manage')
      ? (await tx.select({ id: catalogProducts.id }).from(catalogProducts).where(isNotNull(catalogProducts.publishedAt)).limit(1)).length > 0
      : null;
    return {
      ok: true,
      guide: {
        role: actor.role as AdminRole,
        dismissed: Boolean(me?.dismissedAt),
        categoryDone,
        roundingDone,
        productDone,
        photoDone,
        publishDone,
      },
    };
  });
}

/** Skips the guide (`true`) or shows it again (`false`) for the viewer alone. */
export async function setGuideDismissed(viewer: Viewer, dismissed: boolean, deps: PricingDeps = defaultDeps()): Promise<PricingResult> {
  if (!mayAttempt(viewer, 'pricing.view') || typeof dismissed !== 'boolean') return refuse('forbidden');
  return inTransaction<PricingResult>(deps, async (tx) => {
    // One statement checks who they are now and changes only their row.
    const changed = await tx
      .update(users)
      .set({ guideDismissedAt: dismissed ? sql`coalesce(${users.guideDismissedAt}, now())` : null })
      .where(
        and(
          eq(users.id, viewer.id),
          eq(users.active, true),
          eq(users.mustChangePassword, false),
          inArray(users.role, [...ADMIN_ROLES]),
        ),
      )
      .returning({ id: users.id });
    return changed.length > 0 ? { ok: true } : refuse('forbidden');
  });
}
