import styles from './frame.module.css';

/** How many prices are out of date, beside "Prices" in the menu; nothing when none are. */
export function PricesBadge({ count }: { count: number }) {
  if (count < 1) return null;
  return (
    <span className={styles.badge}>
      <span aria-hidden="true">{count}</span>
      <span className="argiva-visually-hidden">
        {count} {count === 1 ? 'price' : 'prices'} out of date
      </span>
    </span>
  );
}
