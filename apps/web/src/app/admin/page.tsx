import { can } from '@argiva/domain';
import Link from 'next/link';
import { AdminShell } from '../../components/admin/admin-shell';
import styles from '../../components/admin/admin.module.css';
import { GuidePanel } from '../../components/admin/guide/guide-panel';
import { guideSteps } from '../../components/admin/guide/steps';
import { ApprovalList } from '../../components/admin/pricing/approval-list';
import { approvalView } from '../../components/admin/pricing/approval-view';
import { Unavailable } from '../../components/admin/pricing/unavailable';
import { HomeProducts } from '../../components/admin/products/home-products';
import { Refused } from '../../components/admin/refused';
import { listPendingRequests } from '../../server/admin/change-requests';
import { readGuide } from '../../server/admin/guide';
import { openAdminPage } from '../../server/admin/open-admin';
import { listProducts } from '../../server/admin/product-reads';
import { decideRequestAction } from './approvals/actions';
import { showGuideAction, skipGuideAction } from './guide/actions';

export const metadata = { title: { absolute: 'Home | ARGIVA Admin' } };

export default async function HomePage() {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const guide = await readGuide(viewer);
  const pending = can(viewer.role, 'pricing.edit') ? await listPendingRequests(viewer) : null;
  const products = await listProducts(viewer);

  return (
    <AdminShell viewer={viewer} current="home" title="Home">
      {guide.ok ? (
        <GuidePanel
          userId={viewer.id}
          dismissed={guide.guide.dismissed}
          steps={guideSteps(guide.guide)}
          skip={skipGuideAction}
          show={showGuideAction}
        />
      ) : (
        <Unavailable message="The getting-started guide could not be loaded." />
      )}
      {pending ? (
        <>
          <h2>Approvals waiting</h2>
          {pending.ok ? (
            <ApprovalList
              requests={pending.requests.map(approvalView)}
              canDecide={can(viewer.role, 'pricing.approve')}
              action={decideRequestAction}
            />
          ) : (
            <Unavailable message={pending.message} />
          )}
        </>
      ) : null}
      {products.ok ? <HomeProducts role={viewer.role} products={products.products} /> : <Unavailable message={products.message} />}
      {pending ? null : (
        <p className={styles.links}>
          You can look at the <Link href="/admin/categories">categories and charges</Link>.
        </p>
      )}
    </AdminShell>
  );
}
