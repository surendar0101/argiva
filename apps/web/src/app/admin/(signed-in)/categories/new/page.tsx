import { can } from '@argiva/domain';
import Link from 'next/link';
import { PageHeader } from '../../../../../components/admin/frame/page-header';
import styles from '../../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../../components/admin/frame/waiting';
import { CategoryEditor } from '../../../../../components/admin/pricing/category-editor';
import { Unavailable } from '../../../../../components/admin/pricing/unavailable';
import { Refused } from '../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../server/admin/open-admin';
import { listTemplates } from '../../../../../server/admin/templates';
import { saveCategoryAction } from '../actions';

export const metadata = { title: 'Add a category' };

export default async function NewCategoryPage() {
  const page = await openAdminPage('pricing.edit');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const templates = await listTemplates(page.viewer);

  return (
    <>
      <PageHeader title="Add a category" />
      <p className={styles.links}>
        <Link href="/admin/categories">Back to categories<LinkPending /></Link>
      </p>
      {templates.ok ? null : <Unavailable message={templates.message} />}
      <CategoryEditor
        action={saveCategoryAction}
        reviewLink={can(page.viewer.role, 'pricing.approve')}
        templates={templates.ok ? templates.templates.filter((template) => template.active) : []}
      />
    </>
  );
}
