import type { ReactNode } from 'react';
import type { Viewer } from '../../../server/auth/guard';
import { SignOutButton } from '../sign-out-button';
import { WaitingChanges } from '../waiting-changes';
import { BottomBar } from './bottom-bar';
import styles from './frame.module.css';
import { menuFor } from './modules';
import { AddProduct, Rail } from './rail';
import { Waiting } from './waiting';
import { You } from './you';

/**
 * What surrounds a signed-in screen: menu down the side on a computer, along the bottom on a phone.
 * It draws what a role may see and guards nothing: every page and action checks for itself.
 */
export function AdminFrame({
  viewer,
  pricesBadge,
  todayBadge,
  children,
}: {
  /** Null for a signed-in person with no admin access: no menu. */
  viewer: Viewer | null;
  /** The count beside "Prices", for those who may publish them. */
  pricesBadge?: ReactNode;
  /** The count beside "Today", for those who may approve. */
  todayBadge?: ReactNode;
  children: ReactNode;
}): ReactNode {
  const badges = pricesBadge || todayBadge ? { prices: pricesBadge, today: todayBadge } : undefined;
  return (
    <div className={styles.frame} data-menu={viewer ? '' : undefined}>
      <a className={styles.skip} href="#admin-page">
        Skip to the page
      </a>
      <Waiting />
      <header className={styles.top} data-frame="top">
        <p className={styles.brand}>
          ARGIVA Silvers <span>Admin</span>
        </p>
        {viewer ? (
          <>
            {menuFor(viewer.role).canAdd ? <AddProduct label="Add product" className={styles.addTop} /> : null}
            <div className={styles.youTop}>
              <You name={viewer.name} role={viewer.role} />
            </div>
          </>
        ) : (
          <SignOutButton />
        )}
      </header>
      {viewer ? <Rail role={viewer.role} you={<You name={viewer.name} role={viewer.role} label />} badges={badges} /> : null}
      <main id="admin-page" className={styles.main} tabIndex={-1}>
        {viewer ? <WaitingChanges person={viewer.id} /> : null}
        {children}
      </main>
      {viewer ? <BottomBar role={viewer.role} badges={badges} /> : null}
    </div>
  );
}
