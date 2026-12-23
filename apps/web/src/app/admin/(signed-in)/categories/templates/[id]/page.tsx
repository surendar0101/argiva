import { can } from '@argiva/domain';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHeader } from '../../../../../../components/admin/frame/page-header';
import styles from '../../../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../../../components/admin/frame/waiting';
import { TemplateDetails } from '../../../../../../components/admin/pricing/item-details';
import { PendingState } from '../../../../../../components/admin/pricing/pending-notice';
import { TemplateEditor } from '../../../../../../components/admin/pricing/template-editor';
import { Unavailable } from '../../../../../../components/admin/pricing/unavailable';
import { Refused } from '../../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../../server/admin/open-admin';
import { pendingFor } from '../../../../../../server/admin/pending-for';
import { listTemplates } from '../../../../../../server/admin/templates';
import { saveTemplateAction } from '../actions';

export const metadata = { title: 'Charge template' };

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const { id } = await params;
  const result = await listTemplates(viewer);
  const back = (
    <p className={styles.links}>
      <Link href="/admin/categories/templates">Back to templates<LinkPending /></Link>
    </p>
  );
  if (!result.ok) {
    return (
      <>
        <PageHeader title="Charge template" />
        {back}
        <Unavailable message={result.message} />
      </>
    );
  }
  const template = result.templates.find((one) => one.id === id);
  if (!template) notFound();

  const canEdit = can(viewer.role, 'pricing.edit');
  const pending = canEdit ? await pendingFor(viewer, 'charge_template', template.id) : undefined;

  return (
    <>
      <PageHeader title={template.name} />
      {back}
      {pending ? <PendingState pending={pending} canDecide={can(viewer.role, 'pricing.approve')} /> : null}
      {canEdit ? (
        <TemplateEditor key={template.id} action={saveTemplateAction} initial={template} />
      ) : (
        <>
          <p>You can look at this template. Only the Owner and Managers can change it.</p>
          <TemplateDetails template={template} />
        </>
      )}
    </>
  );
}
