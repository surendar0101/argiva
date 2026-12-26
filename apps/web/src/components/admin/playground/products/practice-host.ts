/**
 * What the practice desk's parts share: the practice they read and write, refusals in the server's
 * words, and tokens that act once. Nothing here talks to the server.
 */
import { MESSAGES, PRICES_CHANGED, refuse, type PricingRefusal, type PricingRefusalReason } from '../../../../lib/refusal-messages';
import type { Outcome, PracticeProducts, TryAs } from './types';
import type { Apply } from './use-practice';

export const PRACTICE_ENDED = 'Practice has ended. Reload the page to carry on.';

export interface PracticeHost {
  /** Who is signed in. */
  userId: string;
  /** The role being tried. */
  role: TryAs;
  apply: Apply;
  /** The practice as it is now, or null once it has ended (see use-practice.ts). */
  read: () => PracticeProducts | null;
}

/** The reason a practice action refused with these words, if they are a reason's own. */
export const reasonOf = (message: string): PricingRefusalReason | undefined =>
  // Publishing's words for a price that changed are the screen being out of date.
  message === PRICES_CHANGED ? 'stale' : (Object.keys(MESSAGES) as PricingRefusalReason[]).find((reason) => MESSAGES[reason] === message);

export const refusalOf = (message: string): PricingRefusal => refuse(reasonOf(message) ?? 'invalid_details', message);
export const ended = (): PricingRefusal => refuse('signed_out', PRACTICE_ENDED);

/** Runs `work` unless practice has ended. It never throws: a screen is always answered. */
export function answered<T>(host: PracticeHost, refused: (message: string) => T, work: () => T): Promise<T> {
  try {
    return Promise.resolve(host.read() ? work() : refused(PRACTICE_ENDED));
  } catch {
    return Promise.resolve(refused(MESSAGES.unavailable));
  }
}

/**
 * Several practice actions that are one save to the person: `work` sees the practice as it is now and
 * answers the practice to keep (the same one to keep nothing). Null once practice has ended.
 */
export function transact<T>(host: PracticeHost, work: (state: PracticeProducts) => { state: PracticeProducts; answer: T }): T | null {
  let done: { answer: T } | null = null;
  host.apply((current): Outcome => {
    const { state, answer } = work(current);
    done = { answer };
    return state === current ? { ok: false, message: '' } : { ok: true, state };
  });
  return (done as { answer: T } | null)?.answer ?? null;
}

interface Upload {
  target: { productId: string; pieceId: string | null; replacesPhotoId: string | null };
  file?: Blob;
  done?: boolean;
}

interface Memory {
  sent: Map<string, { action: string; answer: unknown }>;
  uploads: Map<string, Upload>;
}

// By the page's `apply`, so that a desk made again (another role) remembers what was sent.
const memories = new WeakMap<Apply, Memory>();

export function memoryOf(host: Pick<PracticeHost, 'apply'>): Memory {
  let memory = memories.get(host.apply);
  if (!memory) memories.set(host.apply, (memory = { sent: new Map(), uploads: new Map() }));
  return memory;
}

/**
 * A token acts once, as on the server (once.ts): sent again it gets the first answer, and with
 * anything else it is refused. Only an answer that `saved` something is kept.
 */
export function once<T>(host: Pick<PracticeHost, 'apply'>, token: string, action: string, work: () => T, saved: (answer: T) => boolean, other: () => T): T {
  const { sent } = memoryOf(host);
  const first = sent.get(token);
  if (first) return first.action === action ? (first.answer as T) : other();
  const answer = work();
  if (saved(answer)) sent.set(token, { action, answer });
  return answer;
}
