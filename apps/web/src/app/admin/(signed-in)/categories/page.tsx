import { can } from '@argiva/domain';
import Link from 'next/link';
import { PageHeader } from '../../../../components/admin/frame/page-header';
import styles from '../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../components/admin/frame/waiting';
import { Unavailable } from '../../../../components/admin/pricing/unavailable';
import { Refused } from '../../../../components/admin/refused';
import { FINISH_LABELS, PURITY_LABELS } from '../../../../lib/pricing-labels';
import { formatRupees } from '../../../../lib/rupees';
import { listCategories } from '../../../../server/admin/categories';
import { openAdminPage } from '../../../../server/admin/open-admin';

export const metadata = { title: 'Categories' };

export default async function CategoriesPage() {
  const page = await openAdminPage('pricing.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const result = await listCategories(page.viewer);

  return (
    <>
      <PageHeader title="Categories" />
      <p>Each category is a kind of silver, with its rate per gram and its usual charges.</p>
      <p className={styles.links}>
        {can(page.viewer.role, 'pricing.edit') ? <Link href="/admin/categories/new">Add a category<LinkPending /></Link> : null}
        <Link href="/admin/categories/templates">Charge templates<LinkPending /></Link>
      </p>
      {!result.ok ? (
        <Unavailable message={result.message} />
      ) : result.categories.length === 0 ? (
        <p>No categories yet.</p>
      ) : (
        <ul className={styles.people}>
          {result.categories.map((category) => (
            <li key={category.id} className={styles.card}>
              <h2 className={styles.cardTitle}>
                <Link className={styles.cardLink} href={`/admin/categories/${category.id}`}>
                  {category.name}
                  <LinkPending />
                </Link>
              </h2>
              <ul className={styles.facts}>
                <li>{formatRupees(category.ratePaisePerGram)} per gram</li>
                <li>{PURITY_LABELS[category.purity]}</li>
                <li data-tone={category.purityVerified ? undefined : 'needs'}>{category.purityVerified ? 'Purity checked' : 'Purity not checked'}</li>
                <li>{FINISH_LABELS[category.finish]}</li>
                <li>{category.lines.length === 1 ? '1 charge' : `${category.lines.length} charges`}</li>
                <li data-tone={category.active ? 'live' : 'off'}>{category.active ? 'Active' : 'Deactivated'}</li>
              </ul>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
