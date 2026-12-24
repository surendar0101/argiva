'use client';

import type { Moved } from './answer';
import type { PageSnapshot } from './engine';
import { useSavePage } from './use-field';

const TIME = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
const WHAT = { archived: 'archived', published: 'published', draft: 'unpublished' } as const;

const kept = (count: number) => `Your ${count} ${count === 1 ? 'change is' : 'changes are'} kept`;

function movedLine({ state, by, at }: Moved, count: number) {
  const what = by ? `${by} ${WHAT[state]} this` : `This was ${WHAT[state]}`;
  return `${what}${at ? ` at ${TIME.format(new Date(at))}` : ''}. ${kept(count)} on this page.`;
}

/** What is said about the whole page; the worst news wins. */
export function statusLine(page: PageSnapshot): string {
  if (page.gone) return 'You are no longer signed in as the same person. Reload this page.';
  if (page.moved) return movedLine(page.moved, page.unsaved);
  if (page.signedOut) return `Your sign-in ended.${page.unsaved ? ` ${kept(page.unsaved)}.` : ''}`;
  if (page.offline) {
    return page.keptOnDevice
      ? 'You are offline. Changes are kept on this phone and saved when you are back.'
      : 'You are offline. Changes are not kept on this device. Keep this page open.';
  }
  if (page.notSaved) return `${page.notSaved} ${page.notSaved === 1 ? 'change' : 'changes'} not saved`;
  if (page.saving) return page.saving === 'slow' ? 'Still saving…' : 'Saving…';
  return page.keptOnDevice ? 'All changes saved' : 'All changes saved. Changes are not kept on this device.';
}

/** The page's one status line. Fields do not speak for themselves, so nothing is said once per field. */
export function SaveStatus({ className }: { className?: string | undefined }) {
  const page = useSavePage();
  return (
    <p className={className} role="status">
      {statusLine(page)}
    </p>
  );
}
