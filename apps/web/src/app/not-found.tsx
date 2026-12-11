import { getConfig } from '@argiva/config';
import { connection } from 'next/server';
import { PageNotFound } from '../components/layout/page-not-found';
import { ShopChrome } from '../components/layout/shop-chrome';
import { ShopLook } from '../components/layout/shop-look';

/** An address that matches nothing: shown as a shop page, in the shop's look. */
export default async function NotFound() {
  // Settings are read when the page is asked for, not at build time.
  await connection();
  return (
    <ShopLook lookId={getConfig().shopLookId}>
      <ShopChrome>
        <PageNotFound />
      </ShopChrome>
    </ShopLook>
  );
}
