'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import styles from './admin.module.css';
import { useHydrated } from './use-hydrated';

/**
 * The menu entries that do not fit along the bottom of a phone. Before the page has loaded it is a
 * plain disclosure, so every entry can still be reached; once it has, it is a button that says
 * whether it is open, closes with Escape (focus goes back to it) and closes after an entry is chosen.
 * On a computer the entries are simply listed down the side and this control is not shown.
 */
export function MoreMenu({ currentLabel, children }: { currentLabel: string | null; children: ReactNode }) {
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const id = useId();
  const item = useRef<HTMLLIElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const elsewhere = (event: PointerEvent) => {
      if (!item.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', elsewhere);
    return () => {
      document.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', elsewhere);
    };
  }, [open]);

  const name = (
    <>
      More
      {currentLabel ? (
        <>
          {' '}
          <span className="argiva-visually-hidden">(current page: {currentLabel})</span>
        </>
      ) : null}
    </>
  );
  const current = currentLabel ? '' : undefined;

  if (!hydrated) {
    return (
      <li className={styles.more}>
        <details className={styles.moreBox}>
          <summary className={styles.moreSummary} data-current={current}>
            {name}
          </summary>
          <div className={styles.morePanel} data-more-panel>
            {children}
          </div>
        </details>
      </li>
    );
  }
  return (
    <li ref={item} className={styles.more}>
      <button
        ref={button}
        type="button"
        className={styles.moreButton}
        aria-expanded={open}
        aria-controls={id}
        data-current={current}
        onClick={() => setOpen((was) => !was)}
      >
        {name}
      </button>
      <div
        id={id}
        className={styles.morePanel}
        data-more-panel
        hidden={!open}
        onClick={(event) => {
          if ((event.target as Element).closest('a')) setOpen(false);
        }}
      >
        {children}
      </div>
    </li>
  );
}
