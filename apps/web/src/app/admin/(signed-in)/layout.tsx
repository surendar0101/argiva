import { can } from '@argiva/domain';
import { Suspense, type ReactNode } from 'react';
import styles from '../../../components/admin/admin.module.css';
import { AdminFrame } from '../../../components/admin/frame/admin-frame';
import { PricesBadge } from '../../../components/admin/frame/prices-badge';
import { openAdminFrame } from '../../../server/admin/open-admin';
import { countPriceReview } from '../../../server/admin/price-review';
import type { Viewer } from '../../../server/auth/guard';

/** Counted apart from the screen, so no screen waits for it. */
async function PricesCount({ viewer }: { viewer: Viewer }) {
  const counted = await countPriceReview(viewer);
  return counted.ok ? <PricesBadge count={counted.count} /> : null;
}

/**
 * The frame around signed-in screens. It guards nothing that a page does not guard itself: Next may
 * keep it on screen between pages without running it again. It waits for the person before it draws,
 * so that someone signed out gets a real redirect; no loading file may sit at or above `app/admin`.
 */
export default async function SignedInLayout({ children }: { children: ReactNode }) {
  const viewer = await openAdminFrame();
  const pricesBadge =
    viewer && can(viewer.role, 'products.price') ? (
      <Suspense fallback={null}>
        <PricesCount viewer={viewer} />
      </Suspense>
    ) : undefined;
  return (
    <AdminFrame viewer={viewer} pricesBadge={pricesBadge}>
      <div className={styles.screen}>{children}</div>
    </AdminFrame>
  );
}
