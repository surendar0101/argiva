'use client';

import { useState } from 'react';
import shared from './home.module.css';
import styles from './silver-guide.module.css';

const GRADES = [92.5, 80, 60] as const;

/** "What's in your silver?": three grades and what each is made of. Says nothing is sterling except by the numbers. */
export function SilverGuide() {
  const [grade, setGrade] = useState<number>(GRADES[0]);
  return (
    <section className={`${shared.section} ${styles.silver}`} aria-labelledby="silver-title">
      <div className={shared.inner}>
        <h2 id="silver-title" className={shared.h2}>
          What’s in your silver?
        </h2>
        <div className={styles.grades} role="group" aria-label="Silver content">
          {GRADES.map((one) => (
            <button key={one} type="button" aria-pressed={one === grade} onClick={() => setGrade(one)}>
              {one}%
            </button>
          ))}
        </div>
        <div className={styles.meter} aria-hidden="true">
          <i data-meter style={{ width: `${grade}%` }} />
        </div>
        <p className={styles.text} aria-live="polite">
          {grade}% silver and {Number((100 - grade).toFixed(1))}% other metals. The composition of each piece is on its own page.
        </p>
      </div>
    </section>
  );
}
