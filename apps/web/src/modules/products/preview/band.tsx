'use client';

/** The band above a preview: what the person is looking at, its tools and one status line. */
import type { ReactNode } from 'react';
import page from '../page/page.module.css';
import styles from './preview.module.css';

export type View = 'page' | 'list';
export type Size = 'phone' | 'computer';

/** Closes the tab; a browser that will not close it goes back to the product instead. */
export function ClosePreview({ href }: { href: string }) {
  return (
    <button
      type="button"
      className={page.button}
      onClick={() => {
        window.close();
        window.setTimeout(() => {
          if (!window.closed) window.location.assign(href);
        }, 200);
      }}
    >
      Close preview
    </button>
  );
}

function Choice<T extends string>({
  label,
  options,
  chosen,
  choose,
  disabled = false,
  className,
}: {
  label: string;
  options: [T, string][];
  chosen: T;
  choose: (value: T) => void;
  disabled?: boolean;
  className?: string | undefined;
}) {
  return (
    <div role="group" aria-label={label} className={`${styles.choice} ${className ?? ''}`}>
      {options.map(([value, words]) => (
        <button key={value} type="button" aria-pressed={chosen === value} disabled={disabled} onClick={() => choose(value)}>
          {words}
        </button>
      ))}
    </div>
  );
}

export interface Tools {
  view: View;
  setView: (view: View) => void;
  size: Size;
  setSize: (size: Size) => void;
  /** Null when this person has nothing waiting that could change the page. */
  waiting: boolean | null;
  setWaiting: (on: boolean) => void;
  offline: boolean;
}

export function Band({ message, closeHref, tools, status }: { message: string | null; closeHref: string; tools: Tools | null; status: ReactNode }) {
  return (
    <div className={styles.band}>
      <h1 className={styles.hidden}>Preview</h1>
      <div className={styles.line}>
        <p className={styles.message}>{message}</p>
        <ClosePreview href={closeHref} />
      </div>
      {tools ? (
        <div className={styles.tools}>
          <Choice<View>
            label="Show"
            options={[
              ['page', 'Page'],
              ['list', 'In a list'],
            ]}
            chosen={tools.view}
            choose={tools.setView}
            disabled={tools.offline}
          />
          <Choice<Size>
            label="Width"
            className={styles.sizes}
            options={[
              ['phone', 'Phone'],
              ['computer', 'Computer'],
            ]}
            chosen={tools.size}
            choose={tools.setSize}
          />
          {tools.waiting === null ? null : (
            <button
              type="button"
              className={styles.toggle}
              aria-pressed={tools.waiting}
              disabled={tools.offline}
              onClick={() => tools.setWaiting(!tools.waiting)}
            >
              Waiting prices
            </button>
          )}
        </div>
      ) : null}
      <div className={styles.status} role="status">
        {status}
      </div>
    </div>
  );
}
