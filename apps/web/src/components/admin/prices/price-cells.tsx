import { formatRupees } from '../../../lib/rupees';
import styles from './prices.module.css';

/** The difference between two customer prices, in words, such as "120 rupees more" shown with the rupee sign. */
export function differenceInWords(fromPaise: number, toPaise: number): string {
  const change = toPaise - fromPaise;
  if (change === 0) return 'No change';
  return `${formatRupees(Math.abs(change))} ${change > 0 ? 'more' : 'less'}`;
}

/** The difference after the two prices, never broken between the sum and its word. */
export function Difference({ fromPaise, toPaise }: { fromPaise: number; toPaise: number }) {
  return (
    <>
      {' · '}
      <span className={styles.amount}>{differenceInWords(fromPaise, toPaise)}</span>
    </>
  );
}

/**
 * A price. With GST off it is just the price. With GST on, what the customer pays comes first and
 * the price before GST is named, so the two are never mixed up.
 */
export function Amount({ finalPaise, beforeGstPaise, gstOn }: { finalPaise: number; beforeGstPaise: number; gstOn: boolean }) {
  if (!gstOn) return <span className={styles.amount}>{formatRupees(finalPaise)}</span>;
  return (
    <span className={styles.pair}>
      <span className={styles.amount}>Customer pays {formatRupees(finalPaise)}</span>{' '}
      <span className={`${styles.amount} ${styles.small}`}>Price before GST {formatRupees(beforeGstPaise)}</span>
    </span>
  );
}

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
