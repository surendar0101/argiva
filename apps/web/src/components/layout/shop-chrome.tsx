import { getConfig } from '@argiva/config';
import type { ReactNode } from 'react';
import { buildOrganizationJsonLd, serializeJsonLd } from '../../lib/seo';
import { CartDrawer } from '../cart/cart-drawer';
import { CartProvider } from '../cart/cart-context';
import { SiteFooter } from './site-footer';
import { StorefrontHeader } from './storefront-header';

/** Everything around a shop page: header, cart, footer and the shop's search-engine details. */
export function ShopChrome({ children }: { children: ReactNode }) {
  const config = getConfig();
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(buildOrganizationJsonLd(config.baseUrl, config.instagramUrl)),
        }}
      />
      <CartProvider>
        <StorefrontHeader />
        {children}
        <CartDrawer />
        <SiteFooter />
      </CartProvider>
    </>
  );
}
