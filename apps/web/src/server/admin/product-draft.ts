import { categories, occasions, silverCategories, sizeLists, styles } from '@argiva/db';
import type { ChargeLine, ChargeOverride } from '@argiva/pricing';
import { eq, inArray } from 'drizzle-orm';
import { overridesProblem } from '../../lib/product-charges';
import { settleReferences, type ProductDetails } from '../../lib/product-schema';
import type { AuditTransaction } from './audit';
import { stop } from './pricing-shared';

export { overridesSchema, parseDraft, type ProductDetails, type ProductDraft } from '../../lib/product-schema';

/**
 * The checks of what a product refers to and of its charge changes. What a draft itself may hold is
 * in lib/product-schema.ts.
 */

/** The charges must work out, and each change must name a charge the silver category has. */
export function checkOverrides(lines: ChargeLine[], overrides: ChargeOverride[]): void {
  const problem = overridesProblem(lines, overrides);
  if (problem) stop('invalid_lines', problem);
}

const tagsNamed = (tx: AuditTransaction, table: typeof occasions | typeof styles, ids: string[]) =>
  ids.length ? tx.select({ id: table.id, retired: table.retired }).from(table).where(inArray(table.id, ids)) : [];

/** Returns the details to save (see `settleReferences`), reading what they refer to. */
export async function checkReferences(
  tx: AuditTransaction,
  next: ProductDetails,
  current: ProductDetails | null,
): Promise<ProductDetails> {
  const [category] = await tx.select({ active: categories.isActive }).from(categories).where(eq(categories.id, next.categoryId));
  const [silver] = next.silverCategoryId
    ? await tx.select().from(silverCategories).where(eq(silverCategories.id, next.silverCategoryId))
    : [];
  const [list] = next.sizeListId
    ? await tx.select({ id: sizeLists.id }).from(sizeLists).where(eq(sizeLists.id, next.sizeListId))
    : [];
  const settled = settleReferences(next, current, {
    category,
    silver,
    sizeList: list !== undefined,
    occasions: await tagsNamed(tx, occasions, next.occasionIds),
    styles: await tagsNamed(tx, styles, next.styleIds),
  });
  if (!settled.ok) stop(settled.reason, settled.message);
  return settled.details;
}
