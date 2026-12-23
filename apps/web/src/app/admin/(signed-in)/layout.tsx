import type { ReactNode } from 'react';
import styles from '../../../components/admin/admin.module.css';
import { AdminFrame } from '../../../components/admin/frame/admin-frame';
import { openAdminFrame } from '../../../server/admin/open-admin';

/**
 * The frame around signed-in screens. It guards nothing that a page does not guard itself: Next may
 * keep it on screen between pages without running it again. It waits for the person before it draws,
 * so that someone signed out gets a real redirect; no loading file may sit at or above `app/admin`.
 */
export default async function SignedInLayout({ children }: { children: ReactNode }) {
  const viewer = await openAdminFrame();
  return (
    <AdminFrame viewer={viewer}>
      <div className={styles.screen}>{children}</div>
    </AdminFrame>
  );
}
