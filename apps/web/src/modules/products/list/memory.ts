/**
 * The list as it was left when a product was opened, so that Back shows the same rows at the same
 * place. It is used once: any other way into the list starts afresh, so that nothing new is hidden.
 *
 * Held in this tab's memory. Signing out does not reload the page, so the key names the person and
 * their role, and one person's rows are never shown to another.
 *
 * To tell Back from a new visit, the list's own entry in the browser's history is marked as it is
 * left. Back returns to that entry; a link to the list makes a new one without the mark.
 */
import type { ListRow } from '../../../server/admin/product-list';

export interface Kept {
  /** The signed-in person, their role and the address. */
  key: string;
  rows: ListRow[];
  opened: string;
  scrollY: number;
}

const MARK = 'argivaList';
let kept: (Kept & { mark: string }) | null = null;

export function keepList(list: Kept): void {
  kept = { ...list, mark: Math.random().toString(36).slice(2) };
  // The router's own fields stay: with them it passes the call straight to the browser.
  window.history.replaceState({ ...(window.history.state as object | null), [MARK]: kept.mark }, '');
}

/** What was kept, if this is the history entry it was left from. */
export function keptList(key: string): Kept | null {
  if (kept?.key !== key) return null;
  return (window.history.state as Record<string, unknown> | null)?.[MARK] === kept.mark ? kept : null;
}

export const forgetList = (): void => void (kept = null);
