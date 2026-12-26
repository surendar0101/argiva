'use client';

/** Practice products held in memory and kept on this device. Nothing here talks to the server. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { deviceDatabase, removeKept } from '../../../../lib/kept-database';
import { writeKept } from '../../../../modules/prices/kept';
import { deviceStorage, markTriedProducts } from '../practice-store';
import { useCleared } from '../use-cleared';
import { loadProducts, PRODUCTS_KEY, resetProducts, saveProducts } from './store';
import type { Outcome, PracticeProducts } from './types';

const CLEARED = 'You have been signed out, or the sign-in page was opened, since this page loaded. Reload this page before carrying on.';

export type Apply = (action: (state: PracticeProducts) => Outcome) => Outcome;

export function usePractice(userId: string) {
  const [storage] = useState(deviceStorage);
  const [loaded] = useState(() => loadProducts(storage));
  const [state, setState] = useState(loaded.state);
  const [warning, setWarning] = useState(loaded.warning);
  const current = useRef(loaded.state);
  const { check } = useCleared();

  const take = useCallback((next: PracticeProducts, problem: string | null) => {
    current.current = next;
    setState(next);
    setWarning(problem);
  }, []);

  // Another tab (for example "Try in playground") may change what is stored.
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== PRODUCTS_KEY) return;
      const again = loadProducts(storage);
      take(again.state, again.warning);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [storage, take]);

  /** Runs an action on the data as it is now, and keeps the result unless it was refused. */
  const apply: Apply = useCallback(
    (action) => {
      // Cleared in another tab: nothing may be kept on the device again, even before this page is told.
      if (check()) return { ok: false, message: CLEARED };
      const outcome = action(current.current);
      if (outcome.ok) {
        take(outcome.state, saveProducts(storage, outcome.state));
        markTriedProducts(storage, userId);
      }
      return outcome;
    },
    [storage, take, userId, check],
  );

  /** The practice as it is now, or null once it has ended. */
  const read = useCallback(() => (check() ? null : current.current), [check]);

  const reset = useCallback(() => {
    if (check()) return;
    const fresh = resetProducts(storage);
    take(fresh.state, fresh.warning);
    // The samples get their ids again, so what was typed for them before must not come back.
    void removeKept(deviceDatabase(), (row) => row.space === 'practice');
    for (const screen of ['rate-change', 'change-many']) writeKept(screen, 'practice', '', null);
  }, [storage, take, check]);

  return { state, warning, apply, read, reset };
}
