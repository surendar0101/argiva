import { can } from '@argiva/domain';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHeader } from '../../../../../components/admin/frame/page-header';
import styles from '../../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../../components/admin/frame/waiting';
import { CategoryEditor } from '../../../../../components/admin/pricing/category-editor';
import { CategoryDetails } from '../../../../../components/admin/pricing/item-details';
import { PendingState } from '../../../../../components/admin/pricing/pending-notice';
import { Unavailable } from '../../../../../components/admin/pricing/unavailable';
import { Refused } from '../../../../../components/admin/refused';
import { listCategories } from '../../../../../server/admin/categories';
import { openAdminPage } from '../../../../../server/admin/open-admin';
import { pendingFor } from '../../../../../server/admin/pending-for';
import { listTemplates } from '../../../../../server/admin/templates';
import { saveCategoryAction } from '../actions';

export const metadata = { title: 'Category' };

export default async function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const { id } = await params;
  const result = await listCategories(viewer);
  const back = (
    <p className={styles.links}>
      <Link href="/admin/categories">Back to categories<LinkPending /></Link>
    </p>
  );
  if (!result.ok) {
    return (
      <>
        <PageHeader title="Category" />
        {back}
        <Unavailable message={result.message} />
      </>
    );
  }
  const category = result.categories.find((one) => one.id === id);
  if (!category) notFound();

  const canEdit = can(viewer.role, 'pricing.edit');
  const pending = canEdit ? await pendingFor(viewer, 'silver_category', category.id) : undefined;
  const templates = canEdit ? await listTemplates(viewer) : null;

  return (
    <>
      <PageHeader title={category.name} />
      {back}
      {pending ? <PendingState pending={pending} canDecide={can(viewer.role, 'pricing.approve')} /> : null}
      {templates ? (
        <>
          {templates.ok ? null : <Unavailable message={templates.message} />}
          <CategoryEditor
            key={category.id}
            action={saveCategoryAction}
            reviewLink={can(viewer.role, 'pricing.approve')}
            initial={category}
            templates={templates.ok ? templates.templates.filter((template) => template.active) : []}
          />
        </>
      ) : (
        <>
          <p>You can look at this category. Only the Owner and Managers can change it.</p>
          <CategoryDetails category={category} />
        </>
      )}
    </>
  );
}
