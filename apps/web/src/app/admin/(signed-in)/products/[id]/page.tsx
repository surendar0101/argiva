import { can, mayEditDetails } from '@argiva/domain';
import { Unavailable } from '../../../../../components/admin/pricing/unavailable';
import { DetailsForm } from '../../../../../components/admin/products/details-form';
import { DetailsSummary } from '../../../../../components/admin/products/details-summary';
import { loadChoices, openProduct } from '../../../../../components/admin/products/open-product';
import { ProductShell } from '../../../../../components/admin/products/product-shell';
import { saveDetailsAction, suggestCodeAction } from '../actions';
import { Refused } from '../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../server/admin/open-admin';

export const metadata = { title: 'Product details' };

export default async function ProductDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const [opened, result] = await Promise.all([openProduct(viewer, params), loadChoices(viewer)]);
  if (!opened.ok) return opened.screen;
  const { product } = opened;
  const editable = mayEditDetails(viewer.role, product.state);
  const chargesFixed =
    !can(viewer.role, 'products.price') &&
    (product.lineOverrides.length > 0 || product.pieces.some((piece) => piece.lineOverrides.length > 0));

  return (
    <ProductShell viewer={viewer} product={product} step="details">
      <h2>Details</h2>
      {!result.ok ? (
        <Unavailable message={result.message} />
      ) : editable ? (
        <DetailsForm
          key={product.id}
          action={saveDetailsAction}
          suggest={suggestCodeAction}
          choices={result.choices}
          initial={product}
          chargesFixed={chargesFixed}
        />
      ) : (
        <>
          {product.state === 'published' ? (
            <p>This product is published. Only the Owner and Managers can change its details.</p>
          ) : null}
          <DetailsSummary product={product} choices={result.choices} />
        </>
      )}
    </ProductShell>
  );
}
