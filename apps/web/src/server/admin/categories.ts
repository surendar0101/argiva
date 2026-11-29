import { finishTypeEnum, purityGradeEnum, silverCategories, silverRateHistory, type FinishType, type PurityGrade } from '@argiva/db';
import type { ChargeLine } from '@argiva/pricing';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { MAX_AMOUNT_PAISE } from '../../lib/pricing-limits';
import type { Viewer } from '../auth/guard';
import {
  activeSchema,
  checkCalculable,
  defaultDeps,
  inTransaction,
  linesSchema,
  mayAttempt,
  nameSchema,
  refusalFor,
  refuse,
  requireActor,
  sameName,
  saveItem,
  type ItemKind,
  type PricingDeps,
  type PricingResult,
  type SaveResult,
} from './pricing-shared';

/**
 * Silver categories: a name, a rate per gram, what the silver is and the usual charges. Never
 * deleted, only deactivated. Every rate is kept in `silver_rate_history`, including the first.
 */

export interface CategoryDraft {
  name: string;
  ratePaisePerGram: number;
  purity: PurityGrade;
  purityVerified: boolean;
  finish: FinishType;
  lines: ChargeLine[];
  active: boolean;
}

export interface CategoryView extends CategoryDraft {
  id: string;
  version: number;
  updatedAt: Date;
}

export type SaveCategoryInput = CategoryDraft & { id?: string | undefined; expectedVersion?: number | undefined };

const schema = z.object({
  name: nameSchema,
  ratePaisePerGram: z.number().int().min(1).max(MAX_AMOUNT_PAISE),
  purity: z.enum(purityGradeEnum),
  purityVerified: z.boolean(),
  finish: z.enum(finishTypeEnum),
  lines: linesSchema,
  active: activeSchema,
});

type Row = typeof silverCategories.$inferSelect;

/** Lines read back from the database lose their field order, so they are checked and rebuilt. */
const values = (row: Row): CategoryDraft => ({
  name: row.name,
  ratePaisePerGram: row.ratePaisePerGram,
  purity: row.purity,
  purityVerified: row.purityVerified,
  finish: row.finish,
  lines: linesSchema.parse(row.lines),
  active: row.active,
});

export const categoryKind: ItemKind<CategoryDraft & Record<string, unknown>> = {
  targetType: 'silver_category',
  savedAction: 'category.saved',
  parse(input) {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      return refusalFor(parsed.error, {
        name: 'invalid_name',
        ratePaisePerGram: 'invalid_rate',
        purity: 'invalid_purity',
        purityVerified: 'invalid_purity',
        finish: 'invalid_finish',
        lines: 'invalid_lines',
        active: 'invalid_status',
      });
    }
    return checkCalculable(parsed.data.lines, parsed.data.ratePaisePerGram) ?? { ok: true, values: { ...parsed.data } };
  },
  async find(tx, id) {
    const [row] = await tx.select().from(silverCategories).where(eq(silverCategories.id, id));
    return row ? { id: row.id, version: row.version, values: { ...values(row) } } : null;
  },
  async nameTaken(tx, name, exceptId) {
    const same = sameName(silverCategories.name, name);
    const rows = await tx
      .select({ id: silverCategories.id })
      .from(silverCategories)
      .where(exceptId ? and(same, ne(silverCategories.id, exceptId)) : same)
      .limit(1);
    return rows.length > 0;
  },
  async insert(tx, draft, actorId) {
    const [row] = await tx
      .insert(silverCategories)
      .values(draft)
      .returning({ id: silverCategories.id, version: silverCategories.version });
    await tx.insert(silverRateHistory).values({
      categoryId: row!.id,
      oldRatePaisePerGram: null,
      newRatePaisePerGram: draft.ratePaisePerGram,
      changedBy: actorId,
    });
    return row!;
  },
  async update(tx, current, draft, actorId) {
    const [row] = await tx
      .update(silverCategories)
      .set({ ...draft, version: sql`${silverCategories.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(silverCategories.id, current.id), eq(silverCategories.version, current.version)))
      .returning({ version: silverCategories.version });
    if (!row) return null;
    if (draft.ratePaisePerGram !== current.values.ratePaisePerGram) {
      await tx.insert(silverRateHistory).values({
        categoryId: current.id,
        oldRatePaisePerGram: current.values.ratePaisePerGram,
        newRatePaisePerGram: draft.ratePaisePerGram,
        changedBy: actorId,
      });
    }
    return row;
  },
};

/** Creates (no `id`) or changes a category: at once for an Owner, as a request for a Manager. */
export function saveCategory(viewer: Viewer, input: SaveCategoryInput, deps: PricingDeps = defaultDeps()): Promise<SaveResult> {
  return saveItem(categoryKind, viewer, input, deps);
}

/** Every category, active or not, by name. */
export async function listCategories(
  viewer: Viewer,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ categories: CategoryView[] }>> {
  if (!mayAttempt(viewer, 'pricing.view')) return refuse('forbidden');
  return inTransaction<PricingResult<{ categories: CategoryView[] }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'pricing.view');
    const rows = await tx.select().from(silverCategories).orderBy(sql`lower(${silverCategories.name})`, asc(silverCategories.id));
    return {
      ok: true,
      categories: rows.map((row) => ({ id: row.id, ...values(row), version: row.version, updatedAt: row.updatedAt })),
    };
  });
}
