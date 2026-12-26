/**
 * The typing and ticks of a rate change, kept in this tab so that a lost connection or an ended
 * sign-in loses nothing. They come back for the same person only; anyone else's are removed.
 */
import type { ProposedRate } from '../../../server/admin/rate-change';
import type { Choice } from './rows';
import type { Sent } from './sent';

export interface Kept {
  ticks: Record<string, boolean>;
  choices: Record<string, Choice>;
  step: 1 | 2;
  typed: Record<string, string>;
  proposed: ProposedRate[];
  /** What was left after the last send: kept, but no longer something unsent. */
  settled: Record<string, boolean>;
  /** The proposal the ticks were made for. */
  basis: string | null;
  sent: Sent | null;
  batch: { rates: string; id: string } | null;
  /** The price version of each ticked row, to name those that changed meanwhile. */
  seen: Record<string, number>;
}

const keyFor = (space: string) => `argiva.rate-change.${space}`;

export function readKept(space: string, person: string): Kept | null {
  if (typeof window === 'undefined') return null;
  try {
    const found = JSON.parse(window.sessionStorage.getItem(keyFor(space)) ?? 'null') as (Kept & { person: string }) | null;
    if (found?.person === person) return found;
    window.sessionStorage.removeItem(keyFor(space));
  } catch {
    // Storage refused or unreadable: nothing is restored.
  }
  return null;
}

export function writeKept(space: string, person: string, kept: Kept | null): void {
  try {
    if (kept) window.sessionStorage.setItem(keyFor(space), JSON.stringify({ person, ...kept }));
    else window.sessionStorage.removeItem(keyFor(space));
  } catch {
    // Storage full or refused: the screen still works.
  }
}
