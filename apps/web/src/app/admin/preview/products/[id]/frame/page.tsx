import { openAdminPage } from '../../../../../../server/admin/open-admin';
import { getConfig } from '@argiva/config';
import { ShopHeader } from '../../../../../../components/layout/shop-header';
import { ShopLook } from '../../../../../../components/layout/shop-look';
import { SiteFooter } from '../../../../../../components/layout/site-footer';
import { ProductPageView } from '../../../../../../components/product/product-page-view';
import { getCategories } from '../../../../../../lib/catalog';
import { MESSAGES } from '../../../../../../lib/refusal-messages';
import { LeaveOwnPage } from '../../../../../../modules/products/preview/own-page';
import { InAList } from '../../../../../../modules/products/preview/in-a-list';
import { PreviewProvider } from '../../../../../../modules/products/preview/preview-provider';
import { getWhatsapp } from '../../../../../../server/shop-settings';
import { shopContent } from '../../../../../../shop-content';
import { previewMetadata } from '../metadata';
import { openPreview, type PreviewProps } from '../open';

export const metadata = previewMetadata;

/**
 * The shop's product page inside the preview's frame, made of the shop's own parts. Not the shop's
 * chrome: its real bag, bag drawer and details for search engines have no place here.
 */
export default async function PreviewFramePage(props: PreviewProps) {
  const page = await openAdminPage('products.view');
  // Words alone, here and for what `openPreview` refuses: the admin's screens have links into the admin.
  if (!page.allowed) return <p role="alert">{MESSAGES.forbidden}</p>;
  const opened = await openPreview(page.viewer, props);
  if (!opened.ok) return opened.screen;
  const { related } = opened.preview;
  // The only words a preview adds to the shop's page.
  const product = opened.preview.product.name ? opened.preview.product : { ...opened.preview.product, name: 'Name missing' };
  const [collections, whatsapp] = await Promise.all([getCategories(), getWhatsapp()]);
  return (
    <ShopLook lookId={getConfig().shopLookId}>
      <LeaveOwnPage />
      <PreviewProvider>
        <ShopHeader categories={collections} suggestedSearches={shopContent.suggestedSearches} whatsappNumber={whatsapp?.number} />
        {opened.view === 'list' ? (
          <InAList product={product} related={related} collectionName={product.category.name} />
        ) : (
          <ProductPageView product={product} related={related} collections={collections} whatsappNumber={whatsapp?.number ?? null} />
        )}
        <SiteFooter />
      </PreviewProvider>
    </ShopLook>
  );
}
