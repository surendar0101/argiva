'use server';

/** What the product list reads after its first page. Each asks the guard first; the services check the role again. */
import type { Counts } from '../../../../modules/products/list/list-screen';
import { matchingProductIds } from '../../../../server/admin/bulk-offers';
import { openAdminAction } from '../../../../server/admin/open-admin';
import { countProducts, findPiece, listProductPage, type ListQuery } from '../../../../server/admin/product-list';

export async function loadMoreAction(query: ListQuery) {
  const gate = await openAdminAction('products.view');
  if (!gate.allowed) return { ok: false as const };
  return listProductPage(gate.viewer, query);
}

export async function findPieceAction(code: string) {
  const gate = await openAdminAction('products.view');
  if (!gate.allowed) return { ok: false as const };
  return findPiece(gate.viewer, code);
}

/** For "Tick all that match". */
export async function matchingIdsAction(query: ListQuery) {
  const gate = await openAdminAction('products.price');
  if (!gate.allowed) return { ok: false as const, reason: 'forbidden' as const, message: 'You may not set prices.' };
  return matchingProductIds(gate.viewer, query);
}

/** For the filter sheet, which says how many rows a choice would show before it is made. */
export async function countProductsAction(query: ListQuery): Promise<Counts | null> {
  const gate = await openAdminAction('products.view');
  if (!gate.allowed) return null;
  const result = await countProducts(gate.viewer, query);
  return result.ok ? result.counts : null;
}
