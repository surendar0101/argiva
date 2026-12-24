import { can } from '@argiva/domain';
import Link from 'next/link';
import styles from '../../../../../../components/admin/admin.module.css';
import { LinkPending } from '../../../../../../components/admin/frame/waiting';
import { Unavailable } from '../../../../../../components/admin/pricing/unavailable';
import { TryInPlayground } from '../../../../../../components/admin/playground/products/try-in-playground';
import { loadChoices, openProduct } from '../../../../../../components/admin/products/open-product';
import { PriceStep } from '../../../../../../components/admin/products/price-step';
import { ProductShell } from '../../../../../../components/admin/products/product-shell';
import { listCategories } from '../../../../../../server/admin/categories';
import { listPendingRequests } from '../../../../../../server/admin/change-requests';
import { listOffers } from '../../../../../../server/admin/offers';
import { suggestPrices } from '../../../../../../server/admin/prices';
import { saveChargesAction, saveOfferAction, savePieceChargesAction, savePriceAction } from '../../actions';
import { Refused } from '../../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../../server/admin/open-admin';

export const metadata = { title: 'Price' };

const ACTIONS = { savePrice: savePriceAction, saveCharges: saveChargesAction, savePieceCharges: savePieceChargesAction, saveOffer: saveOfferAction };

export default async function PricePage({ params }: { params: Promise<{ id: string }> }) {
  const page = await openAdminPage('products.view');
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const { viewer } = page;
  const { id } = await params;
  const mayPrice = can(viewer.role, 'products.price');
  const opening = openProduct(viewer, params);
  const silverRead = listCategories(viewer);
  // Independent reads go side by side; the two that depend on the product follow it.
  const [opened, categories, suggested, offers, requests, choices] = await Promise.all([
    opening,
    silverRead,
    opening.then((one) => (one.ok && one.product.method === 'calculator' && mayPrice ? suggestPrices(viewer, one.product.id) : null)),
    // Everyone who may see products sees the offers; only those who may price change them.
    listOffers(viewer, id.toLowerCase()),
    opening.then((one) => (one.ok && one.product.pendingPriceRequests.length && mayPrice ? listPendingRequests(viewer) : null)),
    // What practice needs to copy this product. Who asked for a waiting price is not copied.
    loadChoices(viewer, undefined, silverRead),
  ]);
  if (!opened.ok) return opened.screen;
  const { product } = opened;
  const silver =
    product.method === 'calculator' && categories.ok
      ? categories.categories.find((one) => one.id === product.silverCategoryId)
      : undefined;
  const stale = new Set(requests?.ok ? requests.requests.filter((request) => request.stale).map((request) => request.id) : []);

  return (
    <ProductShell viewer={viewer} product={product} step="price">
      <PriceStep
        product={product}
        role={viewer.role}
        silver={silver}
        suggestions={suggested?.ok ? suggested.results : {}}
        stale={stale}
        actions={ACTIONS}
        offers={offers.ok ? offers : undefined}
        sizesLink={<Link href={`/admin/products/${product.id}#section-sizes`}>step 3</Link>}
        decideLink={(label) => (
          <Link className={styles.cardLink} href="/admin">
            {label} on Today
          </Link>
        )}
        problems={
          <>
            {suggested && !suggested.ok ? <Unavailable message="Suggested prices could not be worked out." /> : null}
            {!offers.ok ? <Unavailable message="The offers could not be read." /> : null}
            {requests && !requests.ok ? <Unavailable message="Whether a waiting price is out of date could not be checked." /> : null}
          </>
        }
        next={
          <p className={styles.links}>
            <Link href={`/admin/products/${product.id}#section-publish`}>Next: check<LinkPending /></Link>
          </p>
        }
      />
      {choices.ok ? (
        <TryInPlayground role={viewer.role} product={{ ...product, pendingPriceRequests: [] }} choices={choices.choices} />
      ) : null}
    </ProductShell>
  );
}
