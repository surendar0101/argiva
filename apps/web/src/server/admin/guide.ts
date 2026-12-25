/**
 * The getting-started guide: what the signed-in person has already done, and whether they skipped
 * it. A person can only read and change their own; nothing about who they are comes from a form.
 * Whether someone has tried the playground is not here: the playground sends nothing to the server.
 */
import { catalogPhotos, catalogProducts, changeRequests, pricingSettings, silverCategories, users } from '@argiva/db';
import { can, changeMode, type AdminAction, type AdminRole } from '@argiva/domain';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Viewer } from '../auth/guard';
import { defaultDeps, inTransaction, mayAttempt, refuse, type PricingDeps, type PricingResult } from './pricing-shared';
import { readFor } from './read';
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
  return readFor<PricingResult<{ guide: GuideData }>>(deps, viewer, 'pricing.view', async (db, role) => {
    const readDismissed = async () => {
      const [me] = await db.select({ dismissedAt: users.guideDismissedAt }).from(users).where(eq(users.id, viewer.id));
      return Boolean(me?.dismissedAt);
    };
    const readCategoryDone = async () => {
      const mode = changeMode(await role);
      if (mode === 'apply') {
        // Their changes apply at once: the step is done when any silver category exists.
        return (await db.select({ id: silverCategories.id }).from(silverCategories).limit(1)).length > 0;
      }
      if (mode !== 'request') return null;
      // Their changes are requests: done when they have sent one for a category themselves.
      const sent = await db
        .select({ id: changeRequests.id })
        .from(changeRequests)
        .where(and(eq(changeRequests.targetType, 'silver_category'), eq(changeRequests.requestedBy, viewer.id)))
        .limit(1);
      return sent.length > 0;
    };
    /** Null when the role has no such step, and then nothing is asked. */
    const done = async (action: AdminAction, find: () => PromiseLike<unknown[]>) =>
      can(await role, action) ? (await find()).length > 0 : null;
    const [dismissed, categoryDone, roundingDone, productDone, photoDone, publishDone] = await Promise.all([
      readDismissed(),
      readCategoryDone(),
      // Saving the settings screen always saves the rounding rule; there is no row until then.
      done('settings.edit', () => db.select({ id: pricingSettings.id }).from(pricingSettings).limit(1)),
      done('products.edit', () => db.select({ id: catalogProducts.id }).from(catalogProducts).limit(1)),
      done('products.edit', () => db.select({ id: catalogPhotos.id }).from(catalogPhotos).limit(1)),
      done('products.manage', () =>
        // By state: an archived product keeps its publish date.
        db.select({ id: catalogProducts.id }).from(catalogProducts).where(eq(catalogProducts.state, 'published')).limit(1),
      ),
    ]);
    return { ok: true, guide: { role: await role, dismissed, categoryDone, roundingDone, productDone, photoDone, publishDone } };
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
