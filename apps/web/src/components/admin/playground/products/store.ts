/**
 * Keeping practice products on this device, under their own key: the stage 1 practice data is not
 * touched. Nothing here talks to the server. If what is stored cannot be read the samples are shown
 * and the person is told.
 */
import type { PracticeStorage } from '../practice-store';
import { sampleProducts } from './samples';
import { MAX_STORED_LENGTH, readStored } from './stored';
import type { PracticeProducts } from './types';

export const PRODUCTS_KEY = 'argiva.practice.products.v1';

const UNREADABLE = 'The practice products saved on this device could not be read, so the samples are shown.';
const NO_STORAGE =
  'This browser is not letting the page keep practice on this device. You can still practise, but changes are lost when you leave.';
const NOT_KEPT = 'This change could not be kept on this device. It will be lost when you leave the page.';
const NOT_REMOVED = 'The samples are shown, but the old practice could not be removed from this device and may come back.';

export interface LoadedProducts {
  state: PracticeProducts;
  /** Something the person should know, in plain words. */
  warning: string | null;
}

export function loadProducts(storage: PracticeStorage): LoadedProducts {
  const samples = (warning: string | null): LoadedProducts => ({ state: sampleProducts(), warning });
  let stored: string | null;
  try {
    if (!storage) return samples(NO_STORAGE);
    stored = storage.getItem(PRODUCTS_KEY);
  } catch {
    return samples(NO_STORAGE);
  }
  if (stored === null) return samples(null);
  try {
    const state = stored.length > MAX_STORED_LENGTH ? null : readStored(JSON.parse(stored));
    return state ? { state, warning: null } : samples(UNREADABLE);
  } catch {
    // Not JSON, or nested too deeply to read.
    return samples(UNREADABLE);
  }
}

/** Returns a warning if practice could not be kept. */
export function saveProducts(storage: PracticeStorage, state: PracticeProducts): string | null {
  try {
    if (!storage) return NOT_KEPT;
    storage.setItem(PRODUCTS_KEY, JSON.stringify(state));
    return null;
  } catch {
    return NOT_KEPT;
  }
}

export function resetProducts(storage: PracticeStorage): LoadedProducts {
  try {
    if (!storage) return { state: sampleProducts(), warning: NOT_REMOVED };
    storage.removeItem(PRODUCTS_KEY);
    return { state: sampleProducts(), warning: null };
  } catch {
    return { state: sampleProducts(), warning: NOT_REMOVED };
  }
}
