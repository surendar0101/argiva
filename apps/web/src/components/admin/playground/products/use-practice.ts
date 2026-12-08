'use client';

/** Practice products held in memory and kept on this device. Nothing here talks to the server. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { deviceStorage, markTriedProducts } from '../practice-store';
import { loadProducts, PRODUCTS_KEY, resetProducts, saveProducts } from './store';
import type { Outcome, PracticeProducts } from './types';

export type Apply = (action: (state: PracticeProducts) => Outcome) => Outcome;

export function usePractice(userId: string) {
  const [storage] = useState(deviceStorage);
  const [loaded] = useState(() => loadProducts(storage));
  const [state, setState] = useState(loaded.state);
  const [warning, setWarning] = useState(loaded.warning);
  const current = useRef(loaded.state);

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
      const outcome = action(current.current);
      if (outcome.ok) {
        take(outcome.state, saveProducts(storage, outcome.state));
        markTriedProducts(storage, userId);
      }
      return outcome;
    },
    [storage, take, userId],
  );

  const reset = useCallback(() => {
    const fresh = resetProducts(storage);
    take(fresh.state, fresh.warning);
  }, [storage, take]);

  return { state, warning, apply, reset };
}
