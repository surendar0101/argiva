import Link from 'next/link';
import { PageHeader } from '../../../../../../components/admin/frame/page-header';
import styles from '../../../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../../../components/admin/frame/waiting';
import { TemplateEditor } from '../../../../../../components/admin/pricing/template-editor';
import { Refused } from '../../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../../server/admin/open-admin';
import { saveTemplateAction } from '../actions';

export const metadata = { title: 'Add a template' };

export default async function NewTemplatePage() {
  const page = await openAdminPage('pricing.edit');
  if (!page.allowed) return <Refused viewer={page.viewer} />;

  return (
    <>
      <PageHeader title="Add a template" />
      <p className={styles.links}>
        <Link href="/admin/categories/templates">Back to templates<LinkPending /></Link>
      </p>
      <TemplateEditor action={saveTemplateAction} />
    </>
  );
}
