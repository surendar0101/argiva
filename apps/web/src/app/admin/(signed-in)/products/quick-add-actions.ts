'use server';

/** What Quick add asks of the server: the guard first, then the service, which checks the role again. */
import { revalidatePath } from 'next/cache';
import type { ProductDraft } from '../../../../lib/product-schema';
import { refuse } from '../../../../lib/refusal-messages';
import { openAdminAction } from '../../../../server/admin/open-admin';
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

export async function quickAddAction(input: QuickAddInput) {
  const gate = await openAdminAction('products.edit');
  if (!gate.allowed) return refuse('forbidden', gate.message);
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
  const gate = await openAdminAction('products.edit');
  return gate.allowed ? careFromLast(gate.viewer, categoryId) : null;
}

export async function codeTakenAction(code: string) {
  const gate = await openAdminAction('products.edit');
  return gate.allowed ? codeTaken(gate.viewer, code) : false;
}
