import { can } from '@argiva/domain';
import Link from 'next/link';
import { AdminShell } from '../../components/admin/admin-shell';
import styles from '../../components/admin/admin.module.css';
import { GuidePanel } from '../../components/admin/guide/guide-panel';
import { guideSteps } from '../../components/admin/guide/steps';
import { ApprovalList, type ApprovalView } from '../../components/admin/pricing/approval-list';
import { Unavailable } from '../../components/admin/pricing/unavailable';
import { Refused } from '../../components/admin/refused';
import { categoryChanges, templateChanges } from '../../lib/change-view';
import { formatWhen } from '../../lib/when';
import { listPendingRequests, type PendingRequest } from '../../server/admin/change-requests';
import { readGuide } from '../../server/admin/guide';
import { openAdminPage } from '../../server/admin/open-admin';
import { decideRequestAction } from './approvals/actions';
import { showGuideAction, skipGuideAction } from './guide/actions';

export const metadata = { title: { absolute: 'Home | ARGIVA Admin' } };

const view = (request: PendingRequest): ApprovalView => ({
  id: request.id,
  kind: request.targetType,
  name: request.name,
  isNew: request.targetId === null,
  requestedBy: request.requestedBy.name,
  when: formatWhen(request.createdAt),
  stale: request.stale,
  nameTaken: request.nameTaken,
  rows:
    request.targetType === 'silver_category'
      ? categoryChanges(request.before, request.after)
      : templateChanges(request.before, request.after),
});

export default async function HomePage() {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const guide = await readGuide(viewer);
  const pending = can(viewer.role, 'pricing.edit') ? await listPendingRequests(viewer) : null;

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
              requests={pending.requests.map(view)}
              canDecide={can(viewer.role, 'pricing.approve')}
              action={decideRequestAction}
            />
          ) : (
            <Unavailable message={pending.message} />
          )}
        </>
      ) : (
        <p className={styles.links}>
          You can look at the <Link href="/admin/categories">categories and charges</Link>.
        </p>
      )}
    </AdminShell>
  );
}
