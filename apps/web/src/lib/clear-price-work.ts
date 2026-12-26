/**
 * The price work kept in this tab (ticks, typed prices and rates, the products picked for Change
 * many) is wiped when the person signs out. A session that merely ends keeps it.
 */
const KEPT = ['argiva.rate-change.', 'argiva.change-many.', 'argiva.admin.picked.', 'argiva.practice.picked.'];
/** Practice's part of it: its products are made up, so it goes whenever practice does. */
const PRACTICE = ['argiva.practice.picked.', 'argiva.rate-change.practice', 'argiva.change-many.practice'];

export type Space = 'real' | 'practice';

/** Practice and the real screens each have their own keys, so neither reads the other's choice. */
const pickedStart = (space: Space) => (space === 'practice' ? 'argiva.practice.picked.' : 'argiva.admin.picked.');
/** The products handed from the Products list to Change many. */
export const pickedKey = (space: Space, person: string) => `${pickedStart(space)}${person}`;
/** The ticks of the Products list. */
export const ticksKey = (space: Space, person: string) => `${pickedStart(space)}ticks.${person}`;

/** The tab's own store, or null where the browser refuses it. */
function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function wipe(starts: string[], storage: Storage | null): void {
  if (!storage) return;
  try {
    const keys = Array.from({ length: storage.length }, (_, at) => storage.key(at));
    for (const key of keys) if (key && starts.some((start) => key.startsWith(start))) storage.removeItem(key);
  } catch {
    // Refused: each screen still restores for the same person only.
  }
}

export const clearPriceWork = (storage: Storage | null = tabStorage()): void => wipe(KEPT, storage);
export const clearPracticePriceWork = (storage: Storage | null = tabStorage()): void => wipe(PRACTICE, storage);
/** Only what was picked: the products it names go with practice. */
export const clearPracticePicked = (storage: Storage | null = tabStorage()): void => wipe(['argiva.practice.picked.'], storage);
