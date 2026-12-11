import type { ReactNode } from 'react';
import { TapLink } from '../layout/tap-link';
import styles from './home.module.css';

/** The home page's big call to action: a router link that looks like a button. */
export function HomeButton({ href, tone = 'dark', children }: { href: string; tone?: 'dark' | 'light'; children: ReactNode }) {
  return (
    <TapLink href={href} className={styles.button} data-tone={tone}>
      {children}
    </TapLink>
  );
}
