/**
 * Light, Dark or System for the admin. It is kept per device, not per account: shop phones are
 * shared. The choice sits on the admin's wrapper, never on <html>, which the shop shares.
 */
export type ModeChoice = 'light' | 'dark' | 'system';
export const MODE_KEY = 'argiva.admin.mode';
export const DARK_DEVICE = '(prefers-color-scheme: dark)';

/** Anything unknown, or storage that throws, is 'system'. */
export function readModeChoice(storage: Pick<Storage, 'getItem'> | null): ModeChoice {
  try {
    const value = storage?.getItem(MODE_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function resolveMode(choice: ModeChoice, deviceIsDark: boolean): 'light' | 'dark' {
  if (choice !== 'system') return choice;
  return deviceIsDark ? 'dark' : 'light';
}

/** The browser's storage, or null where it is blocked (reading the property itself can throw). */
function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A choice that storage refused to keep. It lasts until the page is loaded again. */
let unsaved: ModeChoice | null = null;
const listeners = new Set<() => void>();

export const currentChoice = (): ModeChoice => unsaved ?? readModeChoice(browserStorage());

export function saveModeChoice(choice: ModeChoice): void {
  try {
    browserStorage()!.setItem(MODE_KEY, choice);
    unsaved = null;
  } catch {
    unsaved = choice;
  }
  listeners.forEach((listener) => listener());
}

/** Told of a choice made here or in another tab. */
export function subscribeToChoice(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}
