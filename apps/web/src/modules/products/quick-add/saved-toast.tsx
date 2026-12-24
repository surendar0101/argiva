'use client';

/**
 * What Quick add says once its sheet has closed. It is kept outside the pages, as the sheet's page
 * is left for the list, which shows it for 10 seconds.
 */
import { useState, useSyncExternalStore } from 'react';
import { isRedirect } from '../../../components/admin/products/photos-flow';
import { OVER, UndoToast, type Told } from '../page/undo-toast';
import type { QuickAddDesk } from './desk';
import styles from './quick-add.module.css';

export interface Saved extends Told {
  href: string;
  /** Whose it is: the real list and Practice never show each other's. */
  space: QuickAddDesk['space'];
  /** Its Undo is on the way. */
  busy?: boolean;
}

/** A list opened later than this after the words were said does not show them. */
const NEWS_MS = 30_000;

let current: (Saved & { expires: number }) | null = null;
const listeners = new Set<() => void>();
const set = (next: Saved | null) => {
  current = next && { ...next, expires: Date.now() + NEWS_MS };
  for (const listener of listeners) listener();
};
export const saySaved = (saved: Saved) => set(saved);
export const clearSaved = () => set(null);
export const savedNow = () => current;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Undo of publish: takes the product off sale again, unless it has changed since. */
export function undoOfPublish(
  desk: Pick<QuickAddDesk, 'space' | 'unpublish' | 'mayStillSave'>,
  { id, name, href, version }: { id: string; name: string; href: string; version: number },
) {
  async function send() {
    const before = current;
    if (!before || before.busy) return;
    set({ ...before, busy: true });
    const sending = current;
    // Something newer may be said by the time the answer comes: that stays.
    const say = (words: string, again: boolean, signIn = false) => {
      if (current === sending) set({ space: desk.space, words, href, signIn, ...(again ? { undo } : {}) });
    };
    try {
      const refusal = await desk.mayStillSave(id);
      if (refusal) return say(refusal.message, true, refusal.reason === 'signed_out');
      const data = new FormData();
      data.set('id', id);
      data.set('expectedVersion', String(version));
      const answer = await desk.unpublish(data);
      if (answer.status === 'saved') say(`${desk.space === 'practice' ? 'Practice: ' : ''}${name} is a draft again.`, false);
      else if (answer.status === 'error') say(answer.message, !answer.reload && !OVER.includes(answer.message));
    } catch (error) {
      if (isRedirect(error)) throw error;
      say(`No answer came. Open ${name} to see how it is now.`, false);
    }
  }
  const undo = () => void send();
  return undo;
}

const clock = {
  now: () => Date.now(),
  wait: (ms: number, run: () => void) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

export function SavedToast({ space }: { space: QuickAddDesk['space'] }) {
  const said = useSyncExternalStore(subscribe, savedNow, () => null);
  const [opened] = useState(() => Date.now());
  const saved = said && said.space === space && said.expires > opened ? said : null;
  return (
    <div className={styles.saved}>
      <UndoToast told={saved} busy={saved?.busy ?? false} clock={clock} onClose={clearSaved} />
    </div>
  );
}
