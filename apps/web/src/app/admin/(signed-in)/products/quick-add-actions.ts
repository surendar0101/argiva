'use server';

/**
 * What Quick add asks of the server: the guard first, then the service, which checks the role again.
 * None of it redirects, so that what was typed stays on the sheet.
 */
import { revalidatePath } from 'next/cache';
import type { ProductDraft } from '../../../../lib/product-schema';
import { openAdminSave, openAdminSaveAs } from '../../../../server/admin/open-admin';
import { suggestProductCode } from '../../../../server/admin/products';
import { careFromLast, codeTaken, quickAdd, type QuickAddInput } from '../../../../server/admin/quick-add';

/** Every field a new product may be given; anything else sent is dropped. */
const DETAILS: Record<keyof ProductDraft, true> = {
  name: true,
  code: true,
  categoryId: true,
  tracking: true,
  method: true,
  silverCategoryId: true,
  purity: true,
  purityVerified: true,
  finish: true,
  sizeListId: true,
  description: true,
  careInstructions: true,
  returnEligibility: true,
  dimensions: true,
  shippingWeightCentigrams: true,
  packageNote: true,
  searchTitle: true,
  searchDescription: true,
  soldAsPair: true,
  lowStockLimit: true,
  occasionIds: true,
  styleIds: true,
  lineOverrides: true,
  shownFields: true,
};

/** Each item with only its known fields. What is not a list of items is left for the service to refuse. */
function only<T extends object>(list: T[], pick: (item: T) => T): T[] {
  return Array.isArray(list) ? list.map((item) => (item && typeof item === 'object' ? pick(item) : item)) : list;
}

const detailsOf = (details: ProductDraft): ProductDraft =>
  details && typeof details === 'object'
    ? (Object.fromEntries(Object.entries(details).filter(([key]) => Object.hasOwn(DETAILS, key))) as unknown as ProductDraft)
    : details;

/** `person`: whose page sends this (see `openAdminSaveAs`). */
export async function quickAddAction(input: QuickAddInput & { person: string }) {
  const gate = await openAdminSaveAs('products.edit', input?.person);
  if (!gate.allowed) return gate.refusal;
  const { token, details, sizes, prices } = input ?? {};
  const result = await quickAdd(gate.viewer, {
    token,
    details: detailsOf(details),
    sizes: only(sizes, ({ sizeValueId, quantity, weightCentigrams }) => ({
      sizeValueId,
      quantity,
      ...(weightCentigrams === undefined ? {} : { weightCentigrams }),
    })),
    prices: only(prices, ({ sizeValueId, paise }) => ({ sizeValueId, paise })),
  });
  // A new product, its sizes and its price: what those actions redraw (actions.ts).
  if (result.ok) revalidatePath('/admin', 'layout');
  return result;
}

export async function careFromLastAction(categoryId: string) {
  const gate = await openAdminSave('products.edit');
  return gate.allowed ? careFromLast(gate.viewer, categoryId) : null;
}

export async function codeTakenAction(code: string) {
  const gate = await openAdminSave('products.edit');
  return gate.allowed ? codeTaken(gate.viewer, code) : false;
}

/** The next free code of a category, to fill the box in. `suggestCodeAction` would redirect. */
export async function nextCodeAction(categoryId: string) {
  const gate = await openAdminSave('products.edit');
  if (!gate.allowed) return null;
  const result = await suggestProductCode(gate.viewer, categoryId);
  return result.ok ? result.code : null;
}
