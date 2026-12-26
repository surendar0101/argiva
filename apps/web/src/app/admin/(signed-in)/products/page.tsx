import { getConfig } from '@argiva/config';
import { can } from '@argiva/domain';
import { cookies } from 'next/headers';
import { PageHeader } from '../../../../components/admin/frame/page-header';
import { Refused } from '../../../../components/admin/refused';
import { RealList } from '../../../../modules/products/list/real-list';
import { SORT_COOKIE, SORT_LABELS, toQuery } from '../../../../modules/products/list/query';
import { readView } from '../../../../modules/products/list/read-view';
import { SavedToast } from '../../../../modules/products/quick-add/saved-toast';
import { openAdminPage } from '../../../../server/admin/open-admin';
import { countProducts, listProductPage, type ListSort } from '../../../../server/admin/product-list';
import { listShopCategories } from '../../../../server/admin/product-reads';
import { countProductsAction, findPieceAction, loadMoreAction } from './list-actions';

export const metadata = { title: 'Products' };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const saved = (await cookies()).get(SORT_COOKIE)?.value;
  const remembered = saved && Object.hasOwn(SORT_LABELS, saved) ? (saved as ListSort) : undefined;
  const view = readView(await searchParams, remembered, can(viewer.role, 'products.price'));
  const query = toQuery(view);
  // Not waited for: the rows are drawn first and the numbers follow.
  const counts = countProducts(viewer, query).then(
    (result) => (result.ok ? result.counts : null),
    () => null,
  );
  const [result, categories] = await Promise.all([listProductPage(viewer, query), listShopCategories(viewer)]);

  return (
    <>
      <PageHeader title="Products" />
      <RealList
        lookId={getConfig().shopLookId}
        view={view}
        remembered={remembered}
        result={result.ok ? { rows: result.rows, next: result.next, total: result.total } : null}
        counts={counts}
        categories={categories.ok ? categories.categories.map(({ id, name }) => ({ id, name })) : []}
        viewer={{ id: viewer.id, role: viewer.role, canEdit: can(viewer.role, 'products.edit'), canPrice: can(viewer.role, 'products.price') }}
        now={new Date().toISOString()}
        loadMore={loadMoreAction}
        find={findPieceAction}
        count={countProductsAction}
      />
      <SavedToast space="real" />
    </>
  );
}
