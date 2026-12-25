import { can } from '@argiva/domain';
import { Unavailable } from '../../../../../components/admin/pricing/unavailable';
import { loadChoices } from '../../../../../components/admin/products/open-product';
import { Refused } from '../../../../../components/admin/refused';
import { RealQuickAdd } from '../../../../../modules/products/quick-add/real-quick-add';
import { openAdminPage } from '../../../../../server/admin/open-admin';
import { getPricingSettings } from '../../../../../server/admin/settings';
import { photoStorage } from '../../../../../server/storage';
import ProductsPage from '../page';

export const metadata = { title: 'Add a product' };

/** Quick add, as a sheet over the list. */
export default async function NewProductPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const page = await openAdminPage('products.edit');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const [list, result, pricing, { code }] = await Promise.all([
    // Called, not drawn, so that it can be tested like any page.
    ProductsPage({ searchParams: Promise.resolve({}) }),
    loadChoices(viewer),
    can(viewer.role, 'products.price') ? getPricingSettings() : null,
    searchParams,
  ]);

  return (
    <>
      {list}
      {!result.ok ? (
        <Unavailable message={result.message} />
      ) : (
        <RealQuickAdd
          viewer={{ id: viewer.id, role: viewer.role }}
          choices={result.choices}
          pricing={pricing && { rounding: pricing.rounding, gst: pricing.gst }}
          uploadsOn={photoStorage() !== null}
          code={typeof code === 'string' ? code : undefined}
        />
      )}
    </>
  );
}
