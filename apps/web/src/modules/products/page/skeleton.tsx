/** Shown while a product loads: its sections as bars, in the same two columns. */
import { SkeletonShown } from '../../../components/admin/frame/waiting';
import styles from './page.module.css';

const COLUMNS = [
  ['Photos', 'Basics'],
  ['Sizes and stock', 'Price', 'More details'],
];

export function ProductSkeleton() {
  return (
    <div className={styles.screen}>
      <p className="argiva-visually-hidden">Loading</p>
      <SkeletonShown />
      <div aria-hidden="true">
        <div className={styles.head}>
          <span className={styles.bar} data-w="title" />
          <span className={styles.bar} />
        </div>
        <div className={styles.columns}>
          {COLUMNS.map((column) => (
            <div key={column[0]}>
              {column.map((section) => (
                <div key={section} className={styles.section}>
                  <span className={styles.bar} data-w="title" />
                  <span className={styles.bar} />
                  <span className={styles.bar} data-w="long" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
