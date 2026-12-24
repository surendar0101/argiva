import type { ReactNode } from 'react';
import styles from './frame.module.css';

/** The top of a signed-in screen. Holds the page's only h1. */
export function PageHeader({ title, action }: { title: string; action?: ReactNode }): ReactNode {
  return (
    <div className={styles.pageHeader}>
      <h1 className={styles.pageTitle}>{title}</h1>
      {action ? <div className={styles.pageAction}>{action}</div> : null}
    </div>
  );
}
