'use client';

import { createContext, createElement, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { countsUnsaved } from '../../../lib/unsaved-changes';
import type { FieldName, SaveEngine } from './engine';

const Saves = createContext<SaveEngine | null>(null);

/**
 * One product's saving, for the screen under it. Give it a `key` of the product, so that another
 * product gets an engine of its own.
 */
export function SaveProvider({ create, children }: { create: () => SaveEngine; children?: ReactNode }) {
  const [engine] = useState(create);
  useEffect(() => {
    const stop = engine.start();
    const uncount = countsUnsaved(engine.unsavedIds);
    // A tab being closed or put away may get no later chance to keep what was just typed.
    const leaving = () => engine.flush(true);
    const hidden = () => {
      if (document.visibilityState === 'hidden') engine.flush(true);
    };
    window.addEventListener('pagehide', leaving);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', leaving);
      document.removeEventListener('visibilitychange', hidden);
      uncount();
      stop();
    };
  }, [engine]);
  return createElement(Saves.Provider, { value: engine }, children);
}

export function useSaves(): SaveEngine {
  const engine = useContext(Saves);
  if (!engine) throw new Error('This screen needs a SaveProvider.');
  return engine;
}

export function useSavePage() {
  const engine = useSaves();
  return useSyncExternalStore(engine.subscribe, engine.page, engine.firstPage);
}

export function useField(field: FieldName) {
  const engine = useSaves();
  const read = () => engine.field(field);
  const snapshot = useSyncExternalStore(engine.subscribe, read, read);
  return {
    ...snapshot,
    set: (value: unknown, options?: { now?: boolean }) => engine.set(field, value, options),
    blur: () => engine.blur(field),
    retry: () => engine.retry(field),
    keepMine: () => engine.keepMine(field),
    useTheirs: () => engine.useTheirs(field),
  };
}
