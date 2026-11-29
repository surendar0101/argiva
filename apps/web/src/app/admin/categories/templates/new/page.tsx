import Link from 'next/link';
import { AdminShell } from '../../../../../components/admin/admin-shell';
import styles from '../../../../../components/admin/admin.module.css';
import { TemplateEditor } from '../../../../../components/admin/pricing/template-editor';
import { Refused } from '../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../server/admin/open-admin';
import { saveTemplateAction } from '../actions';

export const metadata = { title: 'Add a template' };

export default async function NewTemplatePage() {
  const page = await openAdminPage('pricing.edit');
  if (!page.allowed) return <Refused viewer={page.viewer} />;

  return (
    <AdminShell viewer={page.viewer} current="categories" title="Add a template">
      <p className={styles.links}>
        <Link href="/admin/categories/templates">Back to templates</Link>
      </p>
      <TemplateEditor action={saveTemplateAction} />
    </AdminShell>
  );
}
