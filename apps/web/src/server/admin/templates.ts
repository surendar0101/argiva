import { chargeTemplates } from '@argiva/db';
import type { ChargeLine } from '@argiva/pricing';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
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
  SAMPLE_RATE_PAISE_PER_GRAM,
  sameName,
  saveItem,
  type ItemKind,
  type PricingDeps,
  type PricingResult,
  type SaveResult,
} from './pricing-shared';

/** Reusable sets of charge lines. Never deleted, only deactivated. */

export interface TemplateDraft {
  name: string;
  lines: ChargeLine[];
  active: boolean;
}

export interface TemplateView extends TemplateDraft {
  id: string;
  version: number;
}

export type SaveTemplateInput = TemplateDraft & { id?: string | undefined; expectedVersion?: number | undefined };

const schema = z.object({ name: nameSchema, lines: linesSchema, active: activeSchema });

type Row = typeof chargeTemplates.$inferSelect;

/** Lines read back from the database lose their field order, so they are checked and rebuilt. */
const values = (row: Row): TemplateDraft => ({ name: row.name, lines: linesSchema.parse(row.lines), active: row.active });

export const templateKind: ItemKind<TemplateDraft & Record<string, unknown>> = {
  targetType: 'charge_template',
  savedAction: 'template.saved',
  parse(input) {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      return refusalFor(parsed.error, { name: 'invalid_name', lines: 'invalid_lines', active: 'invalid_status' });
    }
    return checkCalculable(parsed.data.lines, SAMPLE_RATE_PAISE_PER_GRAM) ?? { ok: true, values: { ...parsed.data } };
  },
  async find(tx, id) {
    const [row] = await tx.select().from(chargeTemplates).where(eq(chargeTemplates.id, id));
    return row ? { id: row.id, version: row.version, values: { ...values(row) } } : null;
  },
  async nameTaken(tx, name, exceptId) {
    const same = sameName(chargeTemplates.name, name);
    const rows = await tx
      .select({ id: chargeTemplates.id })
      .from(chargeTemplates)
      .where(exceptId ? and(same, ne(chargeTemplates.id, exceptId)) : same)
      .limit(1);
    return rows.length > 0;
  },
  async insert(tx, draft) {
    const [row] = await tx.insert(chargeTemplates).values(draft).returning({ id: chargeTemplates.id, version: chargeTemplates.version });
    return row!;
  },
  async update(tx, current, draft) {
    const [row] = await tx
      .update(chargeTemplates)
      .set({ ...draft, version: sql`${chargeTemplates.version} + 1` })
      .where(and(eq(chargeTemplates.id, current.id), eq(chargeTemplates.version, current.version)))
      .returning({ version: chargeTemplates.version });
    return row ?? null;
  },
};

/** Creates (no `id`) or changes a template: at once for an Owner, as a request for a Manager. */
export function saveTemplate(viewer: Viewer, input: SaveTemplateInput, deps: PricingDeps = defaultDeps()): Promise<SaveResult> {
  return saveItem(templateKind, viewer, input, deps);
}

/** Every template, active or not, by name. */
export async function listTemplates(
  viewer: Viewer,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ templates: TemplateView[] }>> {
  if (!mayAttempt(viewer, 'pricing.view')) return refuse('forbidden');
  return inTransaction<PricingResult<{ templates: TemplateView[] }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'pricing.view');
    const rows = await tx.select().from(chargeTemplates).orderBy(sql`lower(${chargeTemplates.name})`, asc(chargeTemplates.id));
    return { ok: true, templates: rows.map((row) => ({ id: row.id, ...values(row), version: row.version })) };
  });
}
