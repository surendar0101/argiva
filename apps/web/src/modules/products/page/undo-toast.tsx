/**
 * What was just done, with Undo where there is one. It goes after 10 seconds, but not while it has
 * the focus or the pointer is on it. The status region is always there, so that screen readers hear it.
 */
import { useEffect, useRef, useState } from 'react';
import type { SaveEngineOptions } from '../saves/engine';
import styles from './ready-bar.module.css';

export const UNDO_MS = 10_000;

export interface Told {
  words: string;
  undo?: () => void;
}

export function UndoToast({
  told,
  busy,
  clock,
  onClose,
}: {
  told: Told | null;
  busy: boolean;
  clock: Pick<SaveEngineOptions, 'now' | 'wait'>;
  onClose: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const [pointed, setPointed] = useState(false);
  const left = useRef(UNDO_MS);
  const of = useRef<Told | null>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const paused = focused || pointed || busy;
  useEffect(() => {
    if (of.current !== told) {
      of.current = told;
      left.current = UNDO_MS;
    }
    if (!told || paused) return;
    const from = clock.now();
    const stop = clock.wait(left.current, () => close.current());
    return () => {
      stop();
      left.current = Math.max(0, left.current - (clock.now() - from));
    };
  }, [told, paused, clock]);
  // A toast that went away was not left by the pointer or the focus.
  if (!told && (focused || pointed)) {
    setFocused(false);
    setPointed(false);
  }
  return (
    <div role="status" className={styles.toastPlace}>
      {told ? (
        <div
          className={styles.toast}
          data-testid="undo-toast"
          onPointerEnter={() => setPointed(true)}
          onPointerLeave={() => setPointed(false)}
          onFocus={() => setFocused(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
          }}
        >
          <span>{told.words}</span>
          {told.undo ? (
            <button type="button" aria-disabled={busy || undefined} onClick={told.undo}>
              Undo
            </button>
          ) : null}
          <button type="button" aria-label="Close this message" onClick={onClose}>
            ×
          </button>
        </div>
      ) : null}
    </div>
  );
}
