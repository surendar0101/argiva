import { getConfig } from '@argiva/config';
import type { ReactNode } from 'react';
import { getCategories } from '../../lib/catalog';
import { buildOrganizationJsonLd, serializeJsonLd } from '../../lib/seo';
import { getWhatsapp } from '../../server/shop-settings';
import { shopContent } from '../../shop-content';
import { CartDrawer } from '../cart/cart-drawer';
import { CartProvider } from '../cart/cart-context';
import { ToastProvider } from '../shop/toast';
import { ShopHeader } from './shop-header';
import styles from './shop-chrome.module.css';
import { SiteFooter } from './site-footer';

/**
 * Everything around a shop page: header, bag, footer and the shop's search-engine details.
 * The collections are read once per request (`getCategories` is cached), shared with the page and footer.
 */
export async function ShopChrome({ children }: { children: ReactNode }) {
  const config = getConfig();
  const [categories, whatsapp] = await Promise.all([getCategories(), getWhatsapp()]);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(buildOrganizationJsonLd(config.baseUrl, config.instagramUrl)),
        }}
      />
      <CartProvider>
        <ToastProvider>
          <a href="#main-content" className={styles.skip}>
            Skip to main content
          </a>
          <ShopHeader categories={categories} suggestedSearches={shopContent.suggestedSearches} whatsappNumber={whatsapp?.number} />
          <div id="main-content" tabIndex={-1} className={styles.content}>
            {children}
          </div>
          <CartDrawer />
          <SiteFooter />
        </ToastProvider>
      </CartProvider>
    </>
  );
}
