import { connection } from 'next/server';
import { PageNotFound } from '../components/layout/page-not-found';
import { ShopChrome } from '../components/layout/shop-chrome';

/** An address that matches nothing: shown as a shop page. */
export default async function NotFound() {
  await connection();
  return (
    <ShopChrome>
      <PageNotFound />
    </ShopChrome>
  );
}
