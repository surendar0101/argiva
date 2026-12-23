'use client';

import { useLinkStatus } from 'next/link';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import styles from './frame.module.css';

/** What the frame is waiting for: skeletons on screen, and tapped links whose screen has not come. */
const counts = { skeleton: 0, link: 0 };
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Counted for as long as the caller is on screen and `active`. */
function useCounted(kind: keyof typeof counts, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const add = (step: number) => {
      counts[kind] += step;
      listeners.forEach((listener) => listener());
    };
    add(1);
    return () => add(-1);
  }, [kind, active]);
}

const useAny = (kind: keyof typeof counts) =>
  useSyncExternalStore(
    subscribe,
    () => counts[kind] > 0,
    () => false,
  );

/** Put inside a skeleton. */
export function SkeletonShown(): ReactNode {
  useCounted('skeleton', true);
  return null;
}

/**
 * Put inside a `<Link>`, which must be positioned: a mark from the tap until the screen or its
 * skeleton comes. For the eye only; the frame says "Loading".
 */
export function LinkPending(): ReactNode {
  const { pending } = useLinkStatus();
  useCounted('link', pending);
  return pending ? <span className={styles.pending} data-pending="" aria-hidden="true" /> : null;
}

/**
 * Drawn once by the frame. The spoken "Loading" is always in the page and only its words change, so
 * that it is announced. The bar is for links that leave the screen as they are tapped (in More).
 */
export function Waiting(): ReactNode {
  const skeleton = useAny('skeleton');
  const link = useAny('link');
  return (
    <>
      <p className="argiva-visually-hidden" role="status" data-frame="status">
        {skeleton || link ? 'Loading' : ''}
      </p>
      <div className={styles.progress} data-frame="progress" data-on={link ? '' : undefined} aria-hidden="true" />
    </>
  );
}
