import type { PriceResult } from '@argiva/pricing';
import { formatRupees } from '../../../lib/rupees';
import styles from './prices.module.css';

/** The difference between two customer prices, in words, such as "120 rupees more" shown with the rupee sign. */
export function differenceInWords(fromPaise: number, toPaise: number): string {
  const change = toPaise - fromPaise;
  if (change === 0) return 'No change';
  return `${formatRupees(Math.abs(change))} ${change > 0 ? 'more' : 'less'}`;
}

/**
 * A price. With GST off it is just the price. With GST on, what the customer pays comes first and
 * the price before GST is named, so the two are never mixed up.
 */
export function Amount({ finalPaise, beforeGstPaise, gstOn }: { finalPaise: number; beforeGstPaise: number; gstOn: boolean }) {
  if (!gstOn) return <span className={styles.amount}>{formatRupees(finalPaise)}</span>;
  return (
    <>
      <span className={styles.amount}>Customer pays {formatRupees(finalPaise)}</span>{' '}
      <span className={`${styles.amount} ${styles.small}`}>Price before GST {formatRupees(beforeGstPaise)}</span>
    </>
  );
}

/** A price that was worked out, or the reason it could not be. */
export function Worked({ result, gstOn }: { result: PriceResult; gstOn: boolean }) {
  if (!result.ok) return <span className={styles.why}>{result.detail}</span>;
  return <Amount finalPaise={result.finalPaise} beforeGstPaise={result.chosenPaise} gstOn={gstOn} />;
}

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
