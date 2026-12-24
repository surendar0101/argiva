import { Refused } from '../../../../../components/admin/refused';
import { loadChoices, openProduct } from '../../../../../components/admin/products/open-product';
import { toPageProduct } from '../../../../../modules/products/page/page-product';
import { RealProductPage } from '../../../../../modules/products/page/real-product-page';
import { openAdminPage } from '../../../../../server/admin/open-admin';
import { fieldValues } from '../../../../../server/admin/product-fields';

export const metadata = { title: 'Product details' };

export default async function ProductDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ piece?: string | string[] }>;
}) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const [opened, result, asked] = await Promise.all([openProduct(viewer, params), loadChoices(viewer), searchParams]);
  if (!opened.ok) return opened.screen;
  const piece = asked?.piece;
  return (
    <RealProductPage
      viewer={{ id: viewer.id, role: viewer.role }}
      product={toPageProduct(opened.product, viewer.role)}
      values={fieldValues(opened.product)}
      choices={result.ok ? result.choices : null}
      openedPiece={typeof piece === 'string' ? piece : undefined}
    />
  );
}
