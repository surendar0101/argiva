import { ThemeProvider } from '@argiva/ui';
import type { ThemeId } from '@argiva/design-tokens';
import type { ReactNode } from 'react';
import styles from './shop-look.module.css';

/**
 * Dresses the shop in one look. The wrapper re-scopes the colour, font and shape variables to
 * `lookId`, so the admin (which sits outside it) keeps the look set on the page itself.
 */
export function ShopLook({ lookId, children }: { lookId: ThemeId; children: ReactNode }) {
  return (
    <div data-theme={lookId} className={styles.look}>
      <ThemeProvider themeId={lookId}>{children}</ThemeProvider>
    </div>
  );
}
