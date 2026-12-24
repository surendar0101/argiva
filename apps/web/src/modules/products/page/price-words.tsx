/** "Price now" and the waiting line, as the table and the Price section say them. */
import { formatRupees } from '../../../lib/rupees';
import type { PagePrice } from './page-product';
import styles from './page.module.css';

export const priceNow = (price: PagePrice | null): string =>
  price ? `Price now ${formatRupees(price.finalPaise)}${price.gst ? ' with GST' : ''}` : 'No price yet';

export function Waiting({ waiting }: { waiting: { paise: number | null } | null }) {
  if (!waiting) return null;
  return (
    <span className={styles.waiting}>
      {waiting.paise === null ? 'A price is' : `${formatRupees(waiting.paise)}`} waiting for the Owner
    </span>
  );
}
