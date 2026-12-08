/** What the product screens read, after each page has checked the role. */
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { listCategories } from '../../../server/admin/categories';
import { listLists } from '../../../server/admin/lists';
import { getProduct, listShopCategories, type ProductView } from '../../../server/admin/product-reads';
import type { Viewer } from '../../../server/auth/guard';
import { AdminShell } from '../admin-shell';
import { Unavailable } from '../pricing/unavailable';
import type { ProductChoices } from './choices';

export type OpenedProduct = { ok: true; product: ProductView } | { ok: false; screen: ReactNode };

/** The product of a step, for a viewer the page has already checked. */
export async function openProduct(viewer: Viewer, params: Promise<{ id: string }>): Promise<OpenedProduct> {
  const { id } = await params;
  const result = await getProduct(viewer, id);
  if (result.ok) return { ok: true, product: result.product };
  if (result.reason === 'not_found') notFound();
  return {
    ok: false,
    screen: (
      <AdminShell viewer={viewer} current="products" title="Product">
        <Unavailable message={result.message} />
      </AdminShell>
    ),
  };
}

export async function loadChoices(viewer: Viewer): Promise<{ ok: true; choices: ProductChoices } | { ok: false; message: string }> {
  const shop = await listShopCategories(viewer);
  if (!shop.ok) return shop;
  const silver = await listCategories(viewer);
  if (!silver.ok) return silver;
  const lists = await listLists(viewer);
  if (!lists.ok) return lists;
  return {
    ok: true,
    choices: {
      categories: shop.categories,
      silver: silver.categories,
      sizeLists: lists.sizeLists,
      occasions: lists.occasions,
      styles: lists.styles,
    },
  };
}
