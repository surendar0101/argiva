import { can } from '@argiva/domain';
import Link from 'next/link';
import { PageHeader } from '../../../../../components/admin/frame/page-header';
import styles from '../../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../../components/admin/frame/waiting';
import { Unavailable } from '../../../../../components/admin/pricing/unavailable';
import { Refused } from '../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../server/admin/open-admin';
import { listTemplates } from '../../../../../server/admin/templates';

export const metadata = { title: 'Charge templates' };

export default async function TemplatesPage() {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const result = await listTemplates(page.viewer);

  return (
    <>
      <PageHeader title="Charge templates" />
      <p>A template is a set of charges you can copy into a category, so you do not type them again.</p>
      <p className={styles.links}>
        {can(page.viewer.role, 'pricing.edit') ? <Link href="/admin/categories/templates/new">Add a template<LinkPending /></Link> : null}
        <Link href="/admin/categories">Back to categories<LinkPending /></Link>
      </p>
      {!result.ok ? (
        <Unavailable message={result.message} />
      ) : result.templates.length === 0 ? (
        <p>No templates yet.</p>
      ) : (
        <ul className={styles.people}>
          {result.templates.map((template) => (
            <li key={template.id} className={styles.card}>
              <h2 className={styles.cardTitle}>
                <Link className={styles.cardLink} href={`/admin/categories/templates/${template.id}`}>
                  {template.name}
                  <LinkPending />
                </Link>
              </h2>
              <ul className={styles.facts}>
                <li>{template.lines.length === 1 ? '1 charge' : `${template.lines.length} charges`}</li>
                <li data-tone={template.active ? 'live' : 'off'}>{template.active ? 'Active' : 'Deactivated'}</li>
              </ul>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
