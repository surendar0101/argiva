import { getConfig } from '@argiva/config';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { ShopChrome } from '../../components/layout/shop-chrome';
import { ShopLook } from '../../components/layout/shop-look';

export default async function ShopLayout({ children }: { children: ReactNode }) {
  // Settings are read when the page is asked for, not at build time.
  await connection();
  return (
    <ShopLook lookId={getConfig().shopLookId}>
      <ShopChrome>{children}</ShopChrome>
    </ShopLook>
  );
}
