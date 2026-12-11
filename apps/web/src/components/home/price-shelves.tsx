import { formatInr } from '@argiva/ui';
import { TapLink } from '../layout/tap-link';
import shared from './home.module.css';
import styles from './price-shelves.module.css';

/** "Shop by price": one link to the shop for each shelf that has a piece at or under it. */
export function PriceShelves({ shelves }: { shelves: readonly number[] }) {
  if (shelves.length === 0) return null;
  return (
    <section className={`${shared.section} ${styles.budget}`} aria-labelledby="budget-title">
      <div className={shared.inner}>
        <h2 id="budget-title" className={shared.h2}>
          Shop by price
        </h2>
        <ul className={styles.list}>
          {shelves.map((rupees) => (
            <li key={rupees}>
              <TapLink href={`/shop?max=${rupees}`} className={styles.shelf}>
                {/* One inline item inside the link's flex box, or the space between the words is dropped. */}
                <span>
                  <span className={styles.under}>Under</span> {formatInr(rupees * 100)}
                </span>
              </TapLink>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
