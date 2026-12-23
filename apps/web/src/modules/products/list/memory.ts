/**
 * The list as it was left when a product was opened, so that coming back shows the same rows at the
 * same place. Held in the page's memory only: signing out loads a new page, which empties it.
 */
import type { ListRow } from '../../../server/admin/product-list';

export interface Kept {
  /** The signed-in person and the address; nothing is shown to another person or another search. */
  key: string;
  rows: ListRow[];
  next: string | null;
  total: number;
  opened: string;
  scrollY: number;
}

let kept: Kept | null = null;

export const keepList = (list: Kept): void => void (kept = list);
export const keptList = (key: string): Kept | null => (kept?.key === key ? kept : null);
export const forgetList = (): void => void (kept = null);
