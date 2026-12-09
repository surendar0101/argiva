import { CLEARED_KEY, type PracticeStorage } from './clear-practice';

function mark(storage: PracticeStorage): string | null {
  try {
    return storage?.getItem(CLEARED_KEY) ?? null;
  } catch {
    return null;
  }
}

/**
 * What the device said when this page first looked, kept for the whole page (not for each screen
 * that asks), so a screen that is left and opened again still knows about a clearing in between.
 */
let atOpen: string | null | undefined;

/**
 * Forgets it, so the next look takes a new one. Called where this page clears practice itself
 * (signing out, the sign-in page) and by tests, so only clearings by other tabs are noticed. Signing
 * out and in again without a reload then starts afresh.
 */
export function forgetBaseline(): void {
  atOpen = undefined;
}

/** Whether practice has been cleared by another tab since this page opened. Reads the baseline the first time. */
export function clearedSinceOpen(storage: PracticeStorage): boolean {
  const now = mark(storage);
  if (atOpen === undefined) {
    atOpen = now;
    return false;
  }
  return now !== atOpen;
}
