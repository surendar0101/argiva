/**
 * The list as it was left when a product was opened, so that going back shows the same rows at the
 * same place. It is used once: any other way into the list starts afresh, so that nothing new is
 * hidden.
 *
 * Held in this tab's memory. Signing out does not reload the page, so the key names the person and
 * their role, and one person's rows are never shown to another.
 *
 * There are two ways back. The browser's Back returns to the list's own history entry, which is
 * marked. A "back" link makes a new entry, so it says that it is coming back.
 */
import type { ListRow } from '../../../server/admin/product-list';

export interface Kept {
  /** Who is signed in, as `ownerOf` says it. */
  owner: string;
  /** The list's address: search, chip, sort and filters. */
  address: string;
  /** The same list however its address was written. */
  view: string;
  rows: ListRow[];
  /** Where the pages after these rows start. */
  next: string | null;
  opened: string;
  scrollY: number;
}

export const ownerOf = (viewer: { id: string; role: string }): string => `${viewer.id} ${viewer.role}`;

const MARK = 'argivaList';
const SEEN = 'argivaListSeen';
let kept: (Kept & { mark: string }) | null = null;
let returning = false;

const entry = () => window.history.state as Record<string, unknown> | null;
// The router's own fields stay: with them it passes the call straight to the browser.
const mark = (name: string, value: unknown) => window.history.replaceState({ ...entry(), [name]: value }, '');

export function keepList(list: Kept): void {
  kept = { ...list, mark: Math.random().toString(36).slice(2) };
  returning = false;
  mark(MARK, kept.mark);
}

/** What was kept of this list, if the person is on the way back to it. */
export function keptList(owner: string, view: string): Kept | null {
  if (kept?.owner !== owner || kept.view !== view) return null;
  return returning || entry()?.[MARK] === kept.mark ? kept : null;
}

/** Where a "back to the list" link of this person leads; null when nothing is kept. */
export const returnAddress = (owner: string): string | null => (kept?.owner === owner ? kept.address : null);

/** Said by such a link as it is followed. Tapping anything else first takes it back. */
export function comeBack(): void {
  returning = true;
  document.addEventListener('click', () => void (returning = false), { capture: true, once: true });
}

export const forgetList = (): void => {
  kept = null;
  returning = false;
};

/** Marks the list's history entry as shown, so that returning to it can be told from a new visit. */
export const markSeen = (): void => mark(SEEN, true);
export const seenBefore = (): boolean => typeof window !== 'undefined' && entry()?.[SEEN] === true;
