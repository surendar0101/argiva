import { can } from '@argiva/domain';
import { Refused } from '../../../../../components/admin/refused';
import { loadChoices, openProduct } from '../../../../../components/admin/products/open-product';
import { toPageProduct } from '../../../../../modules/products/page/page-product';
import { RealProductPage } from '../../../../../modules/products/page/real-product-page';
import { openAdminPage } from '../../../../../server/admin/open-admin';
import { suggestPrices } from '../../../../../server/admin/prices';
import { getGoLiveBlockers } from '../../../../../server/admin/publishing';
import { photoStorage } from '../../../../../server/storage';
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
  const opening = openProduct(viewer, params);
  const [opened, result, asked, suggestions, blockers] = await Promise.all([
    opening,
    loadChoices(viewer),
    searchParams,
    // The calculator's prices, for those who may set them.
    opening.then((one) => (one.ok && one.product.method === 'calculator' && can(viewer.role, 'products.price') ? suggestPrices(viewer, one.product.id) : null)),
    // Only a draft is offered Publish.
    opening.then((one) => (one.ok && one.product.state === 'draft' ? getGoLiveBlockers(viewer, one.product.id) : [])),
  ]);
  if (!opened.ok) return opened.screen;
  const piece = asked?.piece;
  return (
    <RealProductPage
      viewer={{ id: viewer.id, role: viewer.role }}
      product={toPageProduct(opened.product, viewer.role, blockers)}
      values={fieldValues(opened.product)}
      choices={result.ok ? result.choices : null}
      uploadsOn={photoStorage() !== null}
      openedPiece={typeof piece === 'string' ? piece : undefined}
      suggested={Object.fromEntries(
        Object.entries(suggestions?.ok ? suggestions.results : {}).flatMap(([id, one]) => (one.ok ? [[id, one.suggestedPaise!]] : [])),
      )}
    />
  );
}
