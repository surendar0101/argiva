import { CheckSummary } from '../../../../../components/admin/products/check-summary';
import { openProduct } from '../../../../../components/admin/products/open-product';
import { ProductActions, ProductShell } from '../../../../../components/admin/products/product-shell';
import { Refused } from '../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../server/admin/open-admin';

export const metadata = { title: 'Check the product' };

export default async function CheckPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const opened = await openProduct(viewer, params);
  if (!opened.ok) return opened.screen;
  const { product } = opened;

  return (
    <ProductShell viewer={viewer} product={product} step="check">
      <CheckSummary product={product} />
      <h2>Copy or archive</h2>
      <ProductActions product={product} role={viewer.role} />
    </ProductShell>
  );
}
