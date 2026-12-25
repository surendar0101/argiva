'use client';

import { useSaidWords } from '../nav';
import type { Moved, PageSnapshot } from './engine';
import { useSavePage } from './use-field';

const TIME = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
const WHAT = { archived: 'archived', published: 'published', draft: 'unpublished' } as const;

const kept = (count: number) => `Your ${count} ${count === 1 ? 'change is' : 'changes are'} kept`;

export function movedLine({ state, by, at }: Moved, count: number) {
  const what = by ? `${by} ${WHAT[state]} this` : `This was ${WHAT[state]}`;
  const line = `${what}${at ? ` at ${TIME.format(new Date(at))}` : ''}. ${kept(count)} on this page.`;
  return by ? line : `${line} Copy your text, then reload.`;
}

/** What is said about the whole page; the worst news wins. */
export function statusLine(page: PageSnapshot): string {
  if (page.gone === 'signed_out') return 'You signed out. Sign in again.';
  if (page.gone) return 'Someone else signed in on this device. Reload this page.';
  // Not "All changes saved" before the kept changes have loaded. A line, so that nothing jumps.
  if (!page.ready) return 'Loading…';
  if (page.moved) return movedLine(page.moved, page.unsaved);
  if (page.signedOut) {
    const what = page.unsaved ? ` ${kept(page.unsaved)}.` : '';
    return `Your sign-in ended.${what}${page.keptOnDevice ? '' : ' Keep this page open.'}`;
  }
  if (page.offline) {
    return page.keptOnDevice
      ? 'You are offline. Changes are kept on this phone and saved when you are back.'
      : 'You are offline. Keep this page open, or your changes will be lost.';
  }
  if (page.notSaved) return `${page.notSaved} ${page.notSaved === 1 ? 'change' : 'changes'} not saved`;
  if (page.saving === 'slow') return 'Still saving…';
  if (page.saving || page.unsaved) return 'Saving…';
  if (page.otherTab) return 'You have changes to this product open in another tab.';
  return page.keptOnDevice
    ? 'All changes saved'
    : 'All changes saved. Keep this page open while you type: this device cannot hold unsaved changes.';
}

/** The page's one status line. Fields do not speak for themselves, so nothing is said once per field. */
export function SaveStatus({ className }: { className?: string | undefined }) {
  const page = useSavePage();
  const saidWords = useSaidWords();
  const line = statusLine(page);
  return (
    <p className={className} role="status" data-testid="save-status">
      {/^(All changes saved|Saved)/.test(line) ? saidWords(line) : line}
    </p>
  );
}
