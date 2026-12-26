/**
 * The work not yet sent on a price screen, kept in this tab so that a lost connection or an ended
 * sign-in loses nothing. It comes back for the same person only; anyone else's is removed.
 */
const keyFor = (screen: string, space: string) => `argiva.${screen}.${space}`;

export function readKept<T>(screen: string, space: string, person: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const found = JSON.parse(window.sessionStorage.getItem(keyFor(screen, space)) ?? 'null') as (T & { person: string }) | null;
    if (found?.person === person) return found;
    window.sessionStorage.removeItem(keyFor(screen, space));
  } catch {
    // Storage refused or unreadable: nothing is restored.
  }
  return null;
}

export function writeKept<T extends object>(screen: string, space: string, person: string, kept: T | null): void {
  try {
    if (kept) window.sessionStorage.setItem(keyFor(screen, space), JSON.stringify({ person, ...kept }));
    else window.sessionStorage.removeItem(keyFor(screen, space));
  } catch {
    // Storage full or refused: the screen still works.
  }
}
