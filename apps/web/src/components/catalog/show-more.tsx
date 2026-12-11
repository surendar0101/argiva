import Link from 'next/link';
import { MOST_SHOWN, PAGE_SIZE, type ShopQuery } from '../../lib/shop-view';
import { hrefOf } from './applied-filters';
import styles from './show-more.module.css';

/**
 * "Show 24 more": a link to the same list with a longer `show`, so it works without scripts and
 * the address can be shared. It replaces the page in the history and keeps the scroll place, so
 * Back leaves the list rather than undoing each step.
 */
export function ShowMore({ basePath, query, shown, more }: { basePath: string; query: ShopQuery; shown: number; more: number }) {
  if (more <= 0) return null;
  if (shown >= MOST_SHOWN) return <p className={styles.note}>Use the filters to narrow these down.</p>;
  return (
    <p className={styles.more}>
      <Link className={styles.link} replace scroll={false} href={hrefOf(basePath, { ...query, show: shown + PAGE_SIZE })}>
        Show {Math.min(PAGE_SIZE, more)} more
      </Link>
    </p>
  );
}
