/**
 * What is typed on the page and saved only by a button: table rows, prices, new pieces. It is kept
 * above the sections and above the saving engine, so that a redraw loses nothing, and so that
 * leaving the page can ask.
 */
import { createContext, useContext, useState, useSyncExternalStore } from 'react';
import type { OwnPrice } from './prices-seen';

export interface Draft {
  /** What this adds to "2 rows not saved" and "2 prices not saved". */
  rows: number;
  prices: number;
  /** Photo uploads not yet saved, and typed descriptions. */
  photos?: number;
  words?: number;
  data: unknown;
}

/** Saves one section; true when nothing of it is left unsaved. */
export type SectionSave = () => Promise<boolean>;

export function createDrafts() {
  let drafts: ReadonlyMap<string, Draft> = new Map();
  const listeners = new Set<() => void>();
  const savers = new Map<string, SectionSave>();
  const stuck = new Set<string>();
  /** Why files were refused, by piece ('' for the product): kept until read, and not unsaved. */
  let refusals: ReadonlyMap<string, string[]> = new Map();
  const tell = () => {
    for (const listener of listeners) listener();
  };
  return {
    /** The drafts no section can save any more (leftovers.tsx). */
    stuck,
    all: () => drafts,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set: (key: string, draft: Draft | null) => {
      if (!draft && !drafts.has(key)) return;
      const next = new Map(drafts);
      if (draft) next.set(key, draft);
      else next.delete(key);
      drafts = next;
      tell();
    },
    /** The prices this person saved and has not yet published from a page that shows them. */
    ownPrices: new Map<string, OwnPrice>(),
    refusals: () => refusals,
    setRefusals: (of: string, words: string[]) => {
      if (!words.length && !refusals.has(of)) return;
      const next = new Map(refusals);
      if (words.length) next.set(of, words);
      else next.delete(of);
      refusals = next;
      tell();
    },
    count: () => {
      let rows = 0;
      let prices = 0;
      let photos = 0;
      let words = 0;
      for (const draft of drafts.values()) {
        rows += draft.rows;
        prices += draft.prices;
        photos += draft.photos ?? 0;
        words += draft.words ?? 0;
      }
      return { rows, prices, photos, words, any: drafts.size > 0 };
    },
    savers,
    /** Something a Save button can still save; photo uploads go by themselves. */
    savable: () => [...drafts].some(([key, draft]) => !draft.photos && !stuck.has(key)),
    /** Saves every section that has something to save. */
    saveAll: async (): Promise<boolean> => {
      let done = true;
      for (const save of [...savers.values()]) done = (await save()) && done;
      return done && drafts.size === 0;
    },
  };
}

export type Drafts = ReturnType<typeof createDrafts>;

export const DraftsContext = createContext<Drafts | null>(null);

export function useDrafts() {
  const given = useContext(DraftsContext);
  const [own] = useState(createDrafts);
  const drafts = given ?? own;
  const all = useSyncExternalStore(drafts.subscribe, drafts.all, drafts.all);
  const refusals = useSyncExternalStore(drafts.subscribe, drafts.refusals, drafts.refusals);
  return { drafts, all, refusals };
}
