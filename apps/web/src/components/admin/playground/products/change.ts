/**
 * How every practice action runs, like a transaction: on a copy, which is kept only if nothing
 * refused and the result can be stored. Also finding what an action is about.
 */
import { can, type AdminAction } from '@argiva/domain';
import { MESSAGES, type PricingRefusalReason } from '../../../../lib/refusal-messages';
import { MAX_STORED_LENGTH, readStored } from './stored';
import type { Outcome, PracticeProduct, PracticeProducts, TryAs } from './types';

class Stopped extends Error {}

export function stop(reason: PricingRefusalReason, message: string = MESSAGES[reason]): never {
  throw new Stopped(message);
}

export const refused = (reason: PricingRefusalReason, message: string = MESSAGES[reason]) => ({ ok: false as const, message });

const FULL = 'Practice cannot hold this. Reset practice to start again.';

type Extras = Pick<Extract<Outcome, { ok: true }>, 'id' | 'status' | 'codes' | 'publish' | 'batch'>;

export function change(
  state: PracticeProducts,
  tryAs: TryAs,
  permission: AdminAction,
  work: (next: PracticeProducts) => Extras | void,
): Outcome {
  if (!can(tryAs, permission)) return refused('forbidden');
  const next = structuredClone(state);
  let extras: Extras;
  try {
    extras = work(next) ?? {};
  } catch (error) {
    if (error instanceof Stopped) return { ok: false, message: error.message };
    throw error;
  }
  next.revision += 1;
  const stored = JSON.stringify(next);
  if (stored.length > MAX_STORED_LENGTH || !readStored(JSON.parse(stored))) return { ok: false, message: FULL };
  return { ok: true, state: next, ...extras };
}

/** Reads something by the same checks as a change, without making one. */
export function look<T>(tryAs: TryAs, permission: AdminAction, work: () => T): { ok: true; value: T } | { ok: false; message: string } {
  if (!can(tryAs, permission)) return refused('forbidden');
  try {
    return { ok: true, value: work() };
  } catch (error) {
    if (error instanceof Stopped) return { ok: false, message: error.message };
    throw error;
  }
}

/** Runs part of an action that may stop, and says why if it did, so the rest of the action can carry on. */
export function attempt<T>(work: () => T): { ok: true; value: T } | { ok: false; message: string } {
  try {
    return { ok: true, value: work() };
  } catch (error) {
    if (error instanceof Stopped) return { ok: false, message: error.message };
    throw error;
  }
}

/** A random id of the shape the real records have. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function findProduct(state: PracticeProducts, productId: string): PracticeProduct {
  return state.products.find((one) => one.id === productId) ?? stop('not_found');
}

/** Nothing but restoring and copying changes an archived product. */
export function openProduct(state: PracticeProducts, productId: string): PracticeProduct {
  const product = findProduct(state, productId);
  if (product.state === 'archived') stop('archived');
  return product;
}

export const touch = (product: PracticeProduct): void => {
  product.updatedAt = new Date().toISOString();
};

/** Sets aside the prices still waiting for these sizes or pieces. */
export function dropRequests(state: PracticeProducts, targetIds: readonly string[]): void {
  state.requests = state.requests.filter((request) => !targetIds.includes(request.targetId));
}

/** Sets aside the offers still waiting for these sizes, pieces or products. */
export function dropOfferRequests(state: PracticeProducts, targetIds: readonly string[]): void {
  state.offerRequests = state.offerRequests.filter((request) => !targetIds.includes(request.targetId));
}

export const targetIdsOf = (product: PracticeProduct): string[] => [...product.sizes, ...product.pieces].map((one) => one.id);

/** Names are compared ignoring capital letters. */
export const isNameTaken = (list: readonly { id: string; name: string }[], name: string, exceptId?: string): boolean =>
  list.some((one) => one.id !== exceptId && one.name.toLowerCase() === name.toLowerCase());
