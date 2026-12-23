import { PageHeader } from '../../../../components/admin/frame/page-header';
import { Unavailable } from '../../../../components/admin/pricing/unavailable';
import { LowStockForm } from '../../../../components/admin/products/list-forms';
import { ListsPanel } from '../../../../components/admin/products/lists-panel';
import { Refused } from '../../../../components/admin/refused';
import { listLists } from '../../../../server/admin/lists';
import { openAdminPage } from '../../../../server/admin/open-admin';
import { getLowStockLimit } from '../../../../server/admin/stock';
import { saveLowStockLimitAction, saveSizeListAction, saveTagAction } from './actions';

export const metadata = { title: 'Size lists and tags' };

export default async function ListsPage() {
  const page = await openAdminPage('lists.manage');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const lists = await listLists(page.viewer);
  const limit = await getLowStockLimit(page.viewer);

  return (
    <>
      <PageHeader title="Size lists and tags" />
      <p>The choices you pick from when entering a product. Nothing is filled in for you.</p>
      <h2>Low stock</h2>
      {limit.ok ? <LowStockForm action={saveLowStockLimitAction} limit={limit.limit} /> : <Unavailable message={limit.message} />}
      {!lists.ok ? (
        <Unavailable message={lists.message} />
      ) : (
        <ListsPanel lists={lists} saveSizeList={saveSizeListAction} saveTag={saveTagAction} />
      )}
    </>
  );
}
