import { clearPracticePriceWork } from '../../../lib/clear-price-work';
import { deviceDatabase, removeKept } from '../../../lib/kept-database';

/**
 * Removing the practice kept on this device, which happens at sign-out and when the sign-in page is
 * reached. It stands alone, so that the admin's other pages do not load the playground with it.
 */
export const PRACTICE_KEY = 'argiva.practice.v1';
export const PRODUCTS_KEY = 'argiva.practice.products.v1';
/** Changed at every clearing, so that a page opened before it can tell. */
export const CLEARED_KEY = 'argiva.practice.cleared';

export type PracticeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

/** The browser's storage, or null where even asking for it is refused. */
export function deviceStorage(): PracticeStorage {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Removes the practice data, made-up and copied. The notes that someone has tried the playground
 * stay. It never throws: signing out must not depend on the browser's storage.
 */
export function clearPractice(storage: PracticeStorage): void {
  clearPracticePriceWork();
  // Changes to practice products that were still waiting go with them.
  void removeKept(deviceDatabase(), (row) => row.space === 'practice');
  for (const key of [PRACTICE_KEY, PRODUCTS_KEY]) {
    try {
      storage?.removeItem(key);
    } catch {
      // The other one is still tried.
    }
  }
  try {
    storage?.setItem(CLEARED_KEY, `${Date.now()}-${Math.random()}`);
  } catch {
    // Open pages are not told. The next visit to the sign-in page clears again.
  }
}
