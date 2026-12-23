import Link from 'next/link';
import { PageHeader } from '../../../../../components/admin/frame/page-header';
import styles from '../../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../../components/admin/frame/waiting';
import { Unavailable } from '../../../../../components/admin/pricing/unavailable';
import { DetailsForm } from '../../../../../components/admin/products/details-form';
import { loadChoices } from '../../../../../components/admin/products/open-product';
import { Refused } from '../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../server/admin/open-admin';
import { saveDetailsAction, suggestCodeAction } from '../actions';

export const metadata = { title: 'Add a product' };

export default async function NewProductPage() {
  const page = await openAdminPage('products.edit');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const result = await loadChoices(page.viewer);

  return (
    <>
      <PageHeader title="Add a product" />
      <p className={styles.links}>
        <Link href="/admin/products">Back to products<LinkPending /></Link>
      </p>
      <p>
        Step 1 of 5: the details. Saving keeps it as a draft; then come photos, sizes and pieces, price and a final check. You can leave and come back
        at any time.
      </p>
      {!result.ok ? (
        <Unavailable message={result.message} />
      ) : !result.choices.categories.some((category) => category.active) ? (
        <p>There are no shop categories yet, so a product cannot be added. Ask for the shop’s categories to be set up.</p>
      ) : (
        <DetailsForm action={saveDetailsAction} suggest={suggestCodeAction} choices={result.choices} />
      )}
    </>
  );
}
