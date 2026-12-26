import { describe, expect, it } from 'vitest';
import { OTHER_RATE_WAITING } from '../../../../lib/refusal-messages';
import { newToken } from '../../../../lib/new-token';
import { decideBatch, type BatchInput } from './batch-actions';
import { practiceAnswers } from './practice-answers';
import { decideRequest, decideRequests, sampleProducts, type PracticeProducts } from './practice-products';
import { practicePriceDesk } from './practice-price-desk';
import { PhotoUrls } from './photo-urls';
import { practiceRequests } from './views';
import type { Outcome } from './types';

/** A practice kept in a variable, as `usePractice` keeps it. */
function holder(start: PracticeProducts = sampleProducts()) {
  let state = start;
  const apply = (action: (now: PracticeProducts) => Outcome) => {
    const outcome = action(state);
    if (outcome.ok) state = outcome.state;
    return outcome;
  };
  const read = () => state;
  const desk = (role: 'owner' | 'manager') => practicePriceDesk({ userId: 'me', role, apply, read, urls: new PhotoUrls(() => 'blob:x', () => {}) });
  return { apply, read, desk };
}

const ring = (state: PracticeProducts) => state.products.find((one) => one.name === 'Practice toe ring')!;

/** A Manager sends the kada at a new rate and a typed toe ring price, as one batch. */
async function sent() {
  const held = holder();
  const manager = held.desk('manager');
  const rates = await manager.silverRates();
  if (!rates.ok) throw new Error('rates');
  const proposed = [{ silverCategoryId: rates.categories[0]!.id, expectedVersion: rates.categories[0]!.version, ratePaisePerGram: 12000 }];
  const review = await manager.review({ proposed });
  if (!review.ok) throw new Error('review');
  const rows = review.rows.map((row) => ({
    target: row.target,
    expectedVersion: row.expectedVersion,
    expectedFinalPaise: (row.calculated as { finalPaise: number }).finalPaise,
  }));
  const size = ring(held.read()).sizes[0]!;
  const typed = { target: { type: 'size' as const, id: size.id }, expectedVersion: size.priceVersion, expectedFinalPaise: 60000, typedPricePaise: 60000 };
  const batchId = newToken();
  const published = await manager.publish({ token: newToken(), rows: [...rows, typed], proposed, batchId });
  expect(published).toMatchObject({ ok: true, done: 2 });
  const state = held.read();
  const ids = [...state.rateRequests, ...state.requests].map((one) => one.id);
  return { ...held, batchId, ids };
}

const step = (state: PracticeProducts, input: BatchInput, role: 'owner' | 'manager' = 'owner') => {
  const outcome = decideBatch(state, role, input);
  expect(outcome).toMatchObject({ ok: true });
  return outcome as Extract<typeof outcome, { ok: true }>;
};

describe('what waits in a practice batch', () => {
  it('lists the rate with its prices, which are judged at the waiting rate', async () => {
    const { read, batchId } = await sent();
    const list = practiceRequests(read());
    expect(list.map((one) => one.targetType).sort()).toEqual(['silver_category', 'size_price', expect.stringMatching(/_price$/)].sort() as string[]);
    expect(list.every((one) => one.batchId === batchId && !one.stale)).toBe(true);
    expect(list.find((one) => one.targetType === 'silver_category')).toMatchObject({
      before: { ratePaisePerGram: 10000 },
      after: { ratePaisePerGram: 12000 },
    });
    expect(list.filter((one) => one.targetType !== 'silver_category')).toMatchObject([{ batchRate: true }, { batchRate: true }]);
  });
});

describe('deciding a practice batch', () => {
  it('applies the rate first, then the prices, and counts prices only', async () => {
    const { read, batchId, ids } = await sent();
    const outcome = step(read(), { batchId, ids, decision: 'approve' });
    expect(outcome.step).toMatchObject({ done: 2, remaining: 0, newer: 0, skipped: [] });
    expect(outcome.step!.decided).toHaveLength(2);
    expect(outcome.state.silver[0]!.ratePaisePerGram).toBe(12000);
    expect(outcome.state.requests).toEqual([]);
    expect(outcome.state.rateRequests).toEqual([]);
    expect(ring(outcome.state).sizes[0]!.price!.finalPaise).toBe(60000);
  });

  it('approves nothing when the rate cannot be applied', async () => {
    const { read, batchId, ids } = await sent();
    const state = structuredClone(read());
    state.silver[0]!.version = 9;
    const outcome = decideBatch(state, 'owner', { batchId, ids, decision: 'approve' });
    expect(outcome).toMatchObject({ ok: false, message: expect.stringMatching(/^Nothing was approved\. .*Practice 92\.5/) as string });
  });

  it('decides only what was seen, and names a price that can no longer be approved', async () => {
    const { apply, read, batchId, ids } = await sent();
    const late = read().requests.find((one) => one.productId === ring(read()).id)!;
    const seen = ids.filter((id) => id !== late.id);
    expect(step(read(), { batchId, ids: seen, decision: 'approve' }).step).toMatchObject({ done: 1, newer: 1 });
    apply((state) => {
      // Its price moved on since it was asked for.
      const next = structuredClone(state);
      ring(next).sizes[0]!.priceVersion += 1;
      return { ok: true, state: next };
    });
    const outcome = step(read(), { batchId, ids, decision: 'approve' });
    expect(outcome.step).toMatchObject({ done: 1, skipped: [{ id: late.id, name: 'Practice toe ring, Size 12' }] });
    expect(outcome.state.requests.map((one) => one.id)).toEqual([late.id]);
  });

  it('sends a batch back without the rate, and only as the Owner', async () => {
    const { read, batchId, ids } = await sent();
    expect(decideBatch(read(), 'manager', { batchId, ids, decision: 'reject' })).toMatchObject({ ok: false });
    const outcome = step(read(), { batchId, ids, decision: 'reject' });
    expect(outcome.step).toMatchObject({ done: 2 });
    expect(outcome.state.requests).toEqual([]);
    expect(outcome.state.rateRequests).toEqual([]);
    expect(outcome.state.silver[0]!.ratePaisePerGram).toBe(10000);
  });

  it('goes in steps of 200', async () => {
    const { read, batchId } = await sent();
    const state = structuredClone(read());
    state.rateRequests = [];
    const one = state.requests[0]!;
    state.requests = Array.from({ length: 201 }, () => ({ ...one, id: newToken() }));
    const input = { batchId, ids: state.requests.map((request) => request.id), decision: 'reject' as const };
    const first = step(state, input);
    expect(first.step).toMatchObject({ done: 200, remaining: 1 });
    expect(step(first.state, input).step).toMatchObject({ done: 1, remaining: 0 });
  });

  it('answers the same token once', async () => {
    const { apply, read, batchId, ids } = await sent();
    const answers = practiceAnswers({ tryAs: 'owner', apply, added: () => {} });
    const data = new FormData();
    data.set('batchId', batchId);
    data.set('decision', 'approve');
    data.set('token', newToken());
    for (const id of ids) data.append('id', id);
    const first = await answers.decideBatch(data);
    expect(first).toMatchObject({ status: 'done', done: 2, remaining: 0 });
    const revision = read().revision;
    expect(await answers.decideBatch(data)).toEqual(first);
    expect(read().revision).toBe(revision);
    data.set('decision', 'reject');
    expect(await answers.decideBatch(data)).toMatchObject({ status: 'error' });
  });

  it('does not let the rate, or a price waiting on it, be decided alone', async () => {
    const { read } = await sent();
    const state = read();
    const rate = state.rateRequests[0]!.id;
    const price = state.requests[0]!.id;
    expect(decideRequest(state, 'owner', { requestId: rate, decision: 'reject' })).toMatchObject({
      ok: false,
      message: expect.stringMatching(/with its prices/) as string,
    });
    expect(decideRequest(state, 'owner', { requestId: price, decision: 'approve' })).toMatchObject({
      ok: false,
      message: expect.stringMatching(/^Approve these together/) as string,
    });
    expect(decideRequests(state, 'owner', { requestIds: [price], decision: 'approve' })).toMatchObject({ ok: true, batch: { done: 0 } });
    expect(decideRequest(state, 'owner', { requestId: price, decision: 'reject' })).toMatchObject({ ok: true });
  });

  it('lets a rate with no prices left be decided by itself', async () => {
    const { read } = await sent();
    const state = structuredClone(read());
    state.requests = [];
    const outcome = decideRequest(state, 'owner', { requestId: state.rateRequests[0]!.id, decision: 'approve' });
    expect(outcome).toMatchObject({ ok: true });
    expect(outcome.ok && outcome.state.silver[0]!.ratePaisePerGram).toBe(12000);
  });
});

describe('a later send in practice', () => {
  /** The typed toe ring price again, into the batch already sent. */
  const later = async (held: Awaited<ReturnType<typeof sent>>) => {
    const manager = held.desk('manager');
    const silver = held.read().silver[0]!;
    const proposed = [{ silverCategoryId: silver.id, expectedVersion: silver.version ?? 1, ratePaisePerGram: 12000 }];
    const size = ring(held.read()).sizes[0]!;
    const row = { target: { type: 'size' as const, id: size.id }, expectedVersion: size.priceVersion, expectedFinalPaise: 65000, typedPricePaise: 65000 };
    return manager.publish({ token: newToken(), rows: [row], proposed, batchId: held.batchId });
  };
  const waitingRate = async (held: Awaited<ReturnType<typeof sent>>) => {
    const read = await held.desk('manager').silverRates();
    return read.ok ? read.categories[0]!.waitingPaise : undefined;
  };

  it('says the rate is waiting, and joins the batch at the same rate', async () => {
    const held = await sent();
    expect(await waitingRate(held)).toBe(12000);
    expect(await later(held)).toMatchObject({ ok: true, done: 1 });
    expect(held.read().rateRequests).toHaveLength(1);
  });

  it('joins with more or fewer silver types when the shared rates are the same', async () => {
    const held = await sent();
    const first = held.read().silver[0]!;
    const added = { ...structuredClone(first), id: newToken(), name: 'Practice 80', ratePaisePerGram: 7000 };
    held.apply((now) => ({ ok: true, state: { ...now, silver: [...now.silver, added] } }));
    const manager = held.desk('manager');
    const at = (id: string, ratePaisePerGram: number) => ({ silverCategoryId: id, expectedVersion: 1, ratePaisePerGram });
    const into = (price: number, proposed: ReturnType<typeof at>[]) => {
      const size = ring(held.read()).sizes[0]!;
      const row = { target: { type: 'size' as const, id: size.id }, expectedVersion: size.priceVersion, expectedFinalPaise: price, typedPricePaise: price };
      return manager.publish({ token: newToken(), rows: [row], proposed, batchId: held.batchId });
    };
    const a = { ...at(first.id, 12000), expectedVersion: first.version ?? 1 };
    expect(await into(61000, [a, at(added.id, 8000)])).toMatchObject({ ok: true, done: 1 });
    expect(await into(62000, [a])).toMatchObject({ ok: true, done: 1 });
    expect(held.read().rateRequests).toHaveLength(2);
    expect(await into(63000, [a, at(added.id, 8100)])).toEqual({ ok: false, reason: 'stale', message: OTHER_RATE_WAITING });
    expect(await into(63000, [at(newToken(), 8100)])).toMatchObject({ ok: false });
    held.apply((now) => ({ ok: true, state: { ...now, silver: now.silver.map((one) => (one.id === added.id ? { ...one, version: 2 } : one)) } }));
    expect(await into(64000, [a])).toMatchObject({ ok: false, reason: 'stale' });
  });

  it('refuses to join once the category changed, as the server does', async () => {
    const held = await sent();
    held.apply((now) => ({ ok: true, state: { ...now, silver: now.silver.map((one) => ({ ...one, version: (one.version ?? 1) + 1 })) } }));
    expect(await waitingRate(held)).toBeNull();
    expect(await later(held)).toMatchObject({ ok: false, reason: 'stale' });
  });

  it('marks a batch overtaken by a newer one at the same rate', async () => {
    const held = await sent();
    const manager = held.desk('manager');
    const silver = held.read().silver[0]!;
    const proposed = [{ silverCategoryId: silver.id, expectedVersion: silver.version ?? 1, ratePaisePerGram: 12000 }];
    const size = ring(held.read()).sizes[0]!;
    const row = { target: { type: 'size' as const, id: size.id }, expectedVersion: size.priceVersion, expectedFinalPaise: 66000, typedPricePaise: 66000 };
    // Another batch files its own rate request, which takes the first's place.
    expect(await manager.publish({ token: newToken(), rows: [row], proposed, batchId: newToken() })).toMatchObject({ ok: true, done: 1 });
    const older = practiceRequests(held.read()).filter((one) => one.batchId === held.batchId);
    expect(older.length).toBeGreaterThan(0);
    expect(older.every((one) => one.stale && 'overtaken' in one && one.overtaken)).toBe(true);
  });
});
