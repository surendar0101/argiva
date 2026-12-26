import { can } from '@argiva/domain';
import Link from 'next/link';
import { PageHeader } from '../../../../components/admin/frame/page-header';
import styles from '../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../components/admin/frame/waiting';
import { GuidePanel } from '../../../../components/admin/guide/guide-panel';
import { guideSteps } from '../../../../components/admin/guide/steps';
import { ApprovalList } from '../../../../components/admin/pricing/approval-list';
import { approvalView } from '../../../../components/admin/pricing/approval-view';
import { Unavailable } from '../../../../components/admin/pricing/unavailable';
import { HomeProducts } from '../../../../components/admin/products/home-products';
import { Refused } from '../../../../components/admin/refused';
import { listPendingRequests } from '../../../../server/admin/change-requests';
import { readGuide } from '../../../../server/admin/guide';
import { openAdminPage } from '../../../../server/admin/open-admin';
import { countPriceReview } from '../../../../server/admin/price-review';
import { listProducts } from '../../../../server/admin/product-reads';
import { decideBatchAction, decideRequestAction, decideRequestsAction } from '../../approvals/actions';
import { showGuideAction, skipGuideAction } from '../../guide/actions';

export const metadata = { title: { absolute: 'Today | ARGIVA Admin' } };

export default async function HomePage() {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  // Independent reads, side by side. A failed one shows its own message and leaves the rest.
  const [guide, pending, products, outOfDate] = await Promise.all([
    readGuide(viewer),
    can(viewer.role, 'pricing.edit') ? listPendingRequests(viewer) : null,
    listProducts(viewer),
    // Prices that no longer match what they would be today: for those who may publish prices.
    can(viewer.role, 'products.price') ? countPriceReview(viewer) : null,
  ]);

  return (
    <>
      <PageHeader title="Today" />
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
      {outOfDate ? (
        outOfDate.ok ? (
          outOfDate.count > 0 ? (
            <p className={styles.notice}>
              <span>
                {outOfDate.count === 1 ? '1 price is out of date.' : `${outOfDate.count} prices are out of date.`}
              </span>
              <Link className={styles.cardLink} href="/admin/prices">
                Review prices
                <LinkPending />
              </Link>
            </p>
          ) : null
        ) : (
          <Unavailable message={outOfDate.message} />
        )
      ) : null}
      {pending ? (
        <>
          <h2>Approvals waiting</h2>
          {pending.ok ? (
            <ApprovalList
              requests={pending.requests.map(approvalView)}
              canDecide={can(viewer.role, 'pricing.approve')}
              action={decideRequestAction}
              batchAction={decideRequestsAction}
              wholeBatchAction={decideBatchAction}
            />
          ) : (
            <Unavailable message={pending.message} />
          )}
        </>
      ) : null}
      {products.ok ? <HomeProducts role={viewer.role} products={products.products} /> : <Unavailable message={products.message} />}
      {pending ? null : (
        <p className={styles.links}>
          You can look at the <Link href="/admin/categories">categories and charges<LinkPending /></Link>.
        </p>
      )}
    </>
  );
}
