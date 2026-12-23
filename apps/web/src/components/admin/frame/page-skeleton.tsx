import type { ReactNode } from 'react';
import styles from './frame.module.css';
import { SkeletonShown } from './waiting';

const FOUR = [1, 2, 3, 4];
const ROWS = [1, 2, 3, 4, 5, 6, 7, 8];

const SHAPES = {
  list: ROWS.map((row) => (
    <div key={row} className={styles.skeletonRow}>
      <span className={styles.skeletonThumb} />
      <span className={styles.skeletonBar} />
      <span className={styles.skeletonStamp} />
    </div>
  )),
  form: FOUR.map((field) => (
    <div key={field} className={styles.skeletonField}>
      <span className={styles.skeletonBar} />
      <span className={styles.skeletonInput} />
    </div>
  )),
  cards: (
    <div className={styles.skeletonCards}>
      {FOUR.map((card) => (
        <div key={card} className={styles.skeletonCard}>
          <span className={styles.skeletonBar} />
          <span className={styles.skeletonStamp} />
        </div>
      ))}
    </div>
  ),
};

/** Shown while a page loads. A screen reader hears "Loading"; the shapes are for the eye only. */
export function PageSkeleton({ kind }: { kind: 'list' | 'form' | 'cards' }): ReactNode {
  return (
    <>
      {/* Read with the page; announced by the frame. */}
      <p className="argiva-visually-hidden">Loading</p>
      <SkeletonShown />
      <div className={styles.skeleton} aria-hidden="true">
        <span className={styles.skeletonTitle} />
        {SHAPES[kind]}
      </div>
    </>
  );
}
