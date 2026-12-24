/** What the product screens read, after each page has checked the role. */
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { listCategories } from '../../../server/admin/categories';
import { listLists } from '../../../server/admin/lists';
import type { PricingDeps } from '../../../server/admin/pricing-shared';
import { getProduct, listShopCategories, type ProductView } from '../../../server/admin/product-reads';
import type { Viewer } from '../../../server/auth/guard';
import { PageHeader } from '../frame/page-header';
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
      <>
        <PageHeader title="Product" />
        <Unavailable message={result.message} />
      </>
    ),
  };
}

export async function loadChoices(
  viewer: Viewer,
  deps?: PricingDeps,
  /** For a page that shows the silver categories itself, so that they are read once. */
  silverRead: ReturnType<typeof listCategories> = listCategories(viewer, deps),
): Promise<{ ok: true; choices: ProductChoices } | { ok: false; message: string }> {
  const [shop, silver, lists] = await Promise.all([
    listShopCategories(viewer, deps),
    silverRead,
    listLists(viewer, deps),
  ]);
  if (!shop.ok) return shop;
  if (!silver.ok) return silver;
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
