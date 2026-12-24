import { Refused } from '../../../../../../components/admin/refused';
import { openAdminPage } from '../../../../../../server/admin/open-admin';
import { getConfig } from '@argiva/config';
import { ShopHeader } from '../../../../../../components/layout/shop-header';
import { ShopLook } from '../../../../../../components/layout/shop-look';
import { SiteFooter } from '../../../../../../components/layout/site-footer';
import { ProductPageView } from '../../../../../../components/product/product-page-view';
import { getCategories } from '../../../../../../lib/catalog';
import { LeaveOwnPage } from '../../../../../../modules/products/preview/own-page';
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
  if (!page.allowed) return <Refused viewer={page.viewer} />;
  const opened = await openPreview(page.viewer, props);
  if (!opened.ok) return opened.screen;
  const { product, related } = opened.preview;
  const [collections, whatsapp] = await Promise.all([getCategories(), getWhatsapp()]);
  return (
    <ShopLook lookId={getConfig().shopLookId}>
      <LeaveOwnPage />
      <PreviewProvider>
        <ShopHeader categories={collections} suggestedSearches={shopContent.suggestedSearches} whatsappNumber={whatsapp?.number} />
        <ProductPageView product={product} related={related} collections={collections} whatsappNumber={whatsapp?.number ?? null} />
        <SiteFooter />
      </PreviewProvider>
    </ShopLook>
  );
}
