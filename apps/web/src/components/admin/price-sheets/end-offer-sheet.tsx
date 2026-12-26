'use client';

/**
 * Ends offers, after one deliberate tap. The items are those the sheet opened with. More than 200 go
 * in several calls, each with its own one-time token, kept until that call has gone through, so a
 * retry ends nothing twice.
 */
import { useRef, useState } from 'react';
import { newToken } from '../../../lib/new-token';
import type { PricingResult } from '../../../lib/refusal-messages';
import type { SaveOffersInput, SkippedOffer } from '../../../server/admin/bulk-offers';
import type { OfferTarget } from '../../../server/admin/offers';
import { MAX_PUBLISH as MAX_PER_CALL } from '../prices/types';
import { ConfirmSheet } from './confirm-sheet';

export type EndItem = {
  target: OfferTarget;
  expectedVersion: number;
  productId: string;
  /** "Toe ring", or "Toe ring, Size 12" for a size's or piece's own offer. */
  name: string;
  /**
   * What ending it does for customers: the full price shows, another running offer on the product may
   * still apply, or nothing, as it has not started.
   */
  effect: 'full' | 'covered' | 'not_started';
  /** A change to it waits for the Owner. */
  waiting: boolean;
};

export interface Ended {
  /** What happened, in words. */
  text: string;
  skipped: SkippedOffer[];
  /** The products whose offers went through. */
  saved: string[];
}

type Save = (input: SaveOffersInput) => Promise<PricingResult<{ mode: 'applied' | 'requested'; done: number; withdrawn: number; skipped: SkippedOffer[] }>>;

const offers = (count: number) => `${count} ${count === 1 ? 'offer' : 'offers'}`;

function question(items: EndItem[]): string {
  if (items.length === 1) return `End the offer on ${items[0]!.name} now?`;
  const products = new Set(items.map((item) => item.productId)).size;
  return products === items.length ? `End the offer on ${products} products now?` : `End ${items.length} offers now?`;
}

function chunksOf(items: EndItem[]) {
  const chunks: { items: EndItem[]; token: string | null }[] = [];
  for (let at = 0; at < items.length; at += MAX_PER_CALL) chunks.push({ items: items.slice(at, at + MAX_PER_CALL), token: null });
  return chunks;
}

/** What customers will see, in as many sentences as the items need. */
function outcome(items: EndItem[], request: boolean): string {
  const when = request ? 'once the Owner approves' : 'at once';
  const has = (effect: EndItem['effect']) => items.some((item) => item.effect === effect);
  const notStarted = items.filter((item) => item.effect === 'not_started').length;
  if (notStarted === items.length) {
    return `${items.length === 1 ? 'It has' : 'They have'} not started, so prices do not change.`;
  }
  const running = has('covered')
    ? 'Another offer on the product still applies where there is one.'
    : notStarted
      ? `Where an offer is running, customers see the full price ${when}.`
      : `Customers see the full price ${when}.`;
  return notStarted ? `${running} An offer that has not started changes no price.` : running;
}

export function EndOfferSheet({
  items,
  request,
  extra,
  reason,
  save,
  onDone,
  onClose,
}: {
  items: EndItem[];
  /** A Manager's end is a request. */
  request: boolean;
  /** More lines for the caller to say. */
  extra?: string[] | undefined;
  reason?: string | null | undefined;
  save: Save;
  onDone: (ended: Ended) => void;
  /** `left` is what to say when something was sent, so the list may be out of date; null when nothing was. */
  onClose: (left: Ended | null) => void;
}) {
  const [asked] = useState(() => items);
  const jobRef = useRef({ chunks: chunksOf(asked), sent: 0, done: 0, withdrawn: 0, skipped: [] as SkippedOffer[], saved: [] as string[] });
  const [progress, setProgress] = useState(0);
  const left = useRef<Ended | null>(null);

  async function confirm(sheetToken: string): Promise<string | void> {
    const job = jobRef.current;
    const doneWords = () =>
      [request ? `Sent ${job.done} for approval.` : `Ended ${offers(job.done)}.`, job.withdrawn ? `Took back ${job.withdrawn} waiting.` : '']
        .filter(Boolean)
        .join(' ');
    while (job.chunks.length) {
      const chunk = job.chunks[0]!;
      chunk.token ??= job.sent ? newToken() : sheetToken;
      const partial = job.sent ? `${doneWords()} ` : '';
      let answer: Awaited<ReturnType<Save>>;
      try {
        answer = await save({
          token: chunk.token,
          items: chunk.items.map(({ target, expectedVersion }) => ({ target, expectedVersion })),
          offer: null,
        });
      } catch {
        // No answer is not a refusal: the call may have done its work.
        left.current = { text: `${partial}No answer came for the last send.`, skipped: job.skipped, saved: job.saved };
        const unsure = job.sent ? 'No answer came for the rest, so some may have gone through.' : 'No answer came, so it may or may not have gone through.';
        return `${partial}${unsure} Try again; nothing is ${request ? 'sent' : 'ended'} twice.`;
      }
      if (!answer.ok) {
        const problem = answer.reason === 'signed_out' ? `Sign in in another tab to ${request ? 'send' : 'end'}.` : answer.message;
        left.current = { text: `${partial}${problem}`, skipped: job.skipped, saved: job.saved };
        return `${partial}${problem}`;
      }
      job.chunks.shift();
      job.sent += chunk.items.length;
      job.done += answer.done;
      job.withdrawn += answer.withdrawn;
      job.skipped.push(...answer.skipped);
      const out = new Set(answer.skipped.map(({ target }) => target.id));
      job.saved.push(...chunk.items.filter(({ target }) => !out.has(target.id)).map((item) => item.productId));
      setProgress(job.sent);
    }
    const out = job.skipped.length;
    const words = [
      doneWords(),
      out ? `${out} ${out === 1 ? 'was' : 'were'} left out.` : '',
    ];
    onDone({ text: words.filter(Boolean).join(' '), skipped: job.skipped, saved: job.saved });
  }

  const one = request ? 'Sending' : 'Ending';
  return (
    <ConfirmSheet
      title={asked.length === 1 ? 'End the offer?' : 'End the offers?'}
      lines={[
        `${question(asked)} ${outcome(asked, request)}`,
        ...(extra ?? []),
        ...(asked.some((item) => item.waiting) ? ['Ending replaces the change that waits for approval.'] : []),
        ...(request ? ['This goes to the Owner as a request.'] : []),
      ]}
      action={request ? 'Send for approval' : 'End offer'}
      busyLabel={asked.length > MAX_PER_CALL ? `${one} ${progress} of ${asked.length}…` : `${one}…`}
      reason={reason}
      onConfirm={confirm}
      onClose={() => onClose(left.current)}
    />
  );
}
