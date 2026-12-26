// Deciding a Manager's batch: the rate first, then its prices. Runs against the throwaway Postgres.
import { auditLogs, catalogProducts, catalogProductSizes, changeRequests, silverCategories, silverRateHistory } from '@argiva/db';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogFixtures, db, designLine, NOWHERE, ok } from '../../../test/catalog-fixtures';
import { STALE_PRICE_MESSAGE } from '../../lib/refusal-messages';
import type { Viewer } from '../auth/guard';
import { saveCategory } from './categories';
import { decideRequest, decideRequests, listPendingRequests, type Decision } from './change-requests';
import { decideBatch } from './price-batches';
import { listPriceReview, publishPrices, type PublishRow } from './price-review';
import { savePrice, type PriceTarget } from './prices';
import { listWaitingRates } from './rate-change';
import { countWaiting } from './waiting-count';

const f = catalogFixtures('price-batches');
let otherSilverId = '';
beforeAll(async () => {
  await f.setUp();
  const [other] = await db
    .insert(silverCategories)
    .values({ name: f.next(), ratePaisePerGram: 7000, purity: '80', purityVerified: true, finish: 'oxidised', lines: [designLine] })
    .returning();
  otherSilverId = other!.id;
});
afterAll(async () => {
  await f.emptyCatalog();
  await db.delete(silverRateHistory).where(eq(silverRateHistory.categoryId, otherSilverId));
  await db.delete(silverCategories).where(eq(silverCategories.id, otherSilverId));
  await db.delete(silverRateHistory).where(eq(silverRateHistory.categoryId, f.silverId));
  await f.tearDown();
});
beforeEach(() => f.emptyCatalog());
afterEach(async () => {
  // `emptyCatalog` does not know of rate requests.
  await db.delete(changeRequests).where(eq(changeRequests.targetId, f.silverId));
  await db.delete(silverRateHistory).where(eq(silverRateHistory.categoryId, f.silverId));
  await db.update(silverCategories).set({ ratePaisePerGram: 10000, lines: [designLine], version: 1 }).where(eq(silverCategories.id, f.silverId));
  await db.delete(changeRequests).where(eq(changeRequests.targetId, otherSilverId));
  await db.delete(silverRateHistory).where(eq(silverRateHistory.categoryId, otherSilverId));
  await db.update(silverCategories).set({ ratePaisePerGram: 7000, version: 1 }).where(eq(silverCategories.id, otherSilverId));
});

const sizeTarget = (id: string): PriceTarget => ({ type: 'size', id });
/** Rs 100 a gram, 10 g and a Rs 300 charge: Rs 1300 saved; Rs 1400 at Rs 110, Rs 1500 at Rs 120. */
async function calculatorSize() {
  const { size } = await f.withSize(f.calculator({ tracking: 'count' }), { weightCentigrams: 1000 });
  ok(await savePrice(f.owner, { target: sizeTarget(size.id), expectedVersion: 1 }));
  return f.size(size.id);
}
/** Sends the prices of these sizes at a new rate, as one batch of the Manager's. */
async function send(sizeIds: string[], ratePaisePerGram = 11000, manager: Viewer = f.manager, batchId = crypto.randomUUID()) {
  const category = await silver();
  const proposed = [{ silverCategoryId: f.silverId, expectedVersion: category.version, ratePaisePerGram }];
  const { rows } = ok(await listPriceReview(manager, { proposed }));
  const publish: PublishRow[] = rows
    .filter((row) => sizeIds.includes(row.target.id))
    .map((row) => ({
      target: row.target,
      expectedVersion: row.expectedVersion,
      expectedFinalPaise: row.calculated.ok ? row.calculated.finalPaise : 0,
    }));
  expect(publish).toHaveLength(sizeIds.length);
  for (let start = 0; start < publish.length; start += 200) {
    const chunk = publish.slice(start, start + 200);
    ok(await publishPrices(manager, { token: crypto.randomUUID(), rows: chunk, proposed, batchId }));
  }
  return batchId;
}
/** A list holding every request the batch has had; `NOWHERE` where there is no batch to read. */
const seen = async (batchId: string) => {
  const found = batchId.length === 36 ? await requestsOf(batchId) : [];
  return found.length ? found.map((request) => request.id) : [NOWHERE];
};
const decide = async (
  batchId: string,
  decision: Decision = 'approve',
  token: string = crypto.randomUUID(),
  viewer: Viewer = f.owner,
  ids?: string[],
) => decideBatch(viewer, { token, batchId, decision, ids: ids ?? (await seen(batchId)) });
const silver = async () => (await db.select().from(silverCategories).where(eq(silverCategories.id, f.silverId)))[0]!;
const requestsOf = (batchId: string) => db.select().from(changeRequests).where(eq(changeRequests.batchId, batchId));
const statusesOf = async (batchId: string) => (await requestsOf(batchId)).map((request) => request.status).sort();
const rateRequestOf = async (batchId: string) => (await requestsOf(batchId)).find((request) => request.targetType === 'silver_category')!;
const priceRequestOf = async (batchId: string) => (await requestsOf(batchId)).find((request) => request.targetType === 'size_price')!;
const priceOf = async (id: string) => (await f.size(id)).priceFinalPaise;
/** The Owner saves the rate, as the silver category screen does. */
const changeRate = async (ratePaisePerGram: number) => {
  const row = await silver();
  ok(
    await saveCategory(f.owner, {
      id: row.id,
      expectedVersion: row.version,
      name: row.name,
      ratePaisePerGram,
      purity: row.purity,
      purityVerified: row.purityVerified,
      finish: row.finish,
      lines: [designLine],
      active: true,
    }),
  );
};
const TOGETHER = 'Approve these together: they use a new silver rate.';
const WITH_PRICES = 'Decide this rate together with its prices: they are waiting with it.';

describe('deciding a batch', () => {
  it('takes a list of 5,000 requests, which a server action can carry, and no more', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    const others = (count: number) => Array.from({ length: count }, () => crypto.randomUUID());
    expect(await decide(batchId, 'approve', crypto.randomUUID(), f.owner, others(5001))).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await decide(batchId, 'approve', crypto.randomUUID(), f.owner, others(5000))).toMatchObject({ ok: false, reason: 'not_found' });
  });

  it('approving applies the rate, then the prices', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const batchId = await send([a.id, b.id]);
    expect(await decide(batchId)).toMatchObject({ ok: true, done: 2, remaining: 0, skipped: [] });
    expect((await silver()).ratePaisePerGram).toBe(11000);
    for (const size of [a, b]) expect(await priceOf(size.id)).toBe(140000);
    expect(await statusesOf(batchId)).toEqual(['approved', 'approved', 'approved']);
  });

  it('lists each request with its batch', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    const { requests } = ok(await listPendingRequests(f.owner));
    expect(requests.filter((request) => request.batchId === batchId)).toHaveLength(2);
  });

  it('lists a fresh batch’s prices as approvable, and as out of date once another rate is saved', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    const listed = async () => ok(await listPendingRequests(f.owner)).requests.filter((request) => request.batchId === batchId);
    expect((await listed()).map((request) => request.stale)).toEqual([false, false]);
    await changeRate(9000);
    expect((await listed()).map((request) => request.stale)).toEqual([true, true]);
  });

  it('says the category was changed, not the rate, when only its charges were', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    const row = await silver();
    ok(
      await saveCategory(f.owner, {
        id: row.id,
        expectedVersion: row.version,
        name: row.name,
        ratePaisePerGram: row.ratePaisePerGram,
        purity: row.purity,
        purityVerified: row.purityVerified,
        finish: row.finish,
        lines: [{ ...designLine, value: 40000 }],
        active: true,
      }),
    );
    const result = await decide(batchId);
    expect(result).toMatchObject({
      ok: false,
      reason: 'stale',
      message: `Nothing was approved. These prices use ₹110 a gram for ${row.name}, but the category was changed since. Reject them and ask again.`,
    });
  });

  it('records the approver on the product of a batch for one product with no new rate', async () => {
    const a = await calculatorSize();
    const batchId = crypto.randomUUID();
    ok(await savePrice(f.manager, { target: sizeTarget(a.id), expectedVersion: 2, typedPricePaise: 200000 }));
    await db.update(changeRequests).set({ batchId }).where(eq(changeRequests.targetId, a.id));
    await db.update(catalogProducts).set({ updatedBy: f.manager.id }).where(eq(catalogProducts.id, a.productId));
    expect(ok(await decide(batchId))).toMatchObject({ done: 1, skipped: [] });
    const [product] = await db.select().from(catalogProducts).where(eq(catalogProducts.id, a.productId));
    expect(product!.updatedBy).toBe(f.owner.id);
  });

  it('finds a batch of any status by its index', async () => {
    const [index] = await db.execute(sql`select indexdef from pg_indexes where indexname = 'change_requests_batch_idx'`);
    expect(index!.indexdef).toContain('WHERE (batch_id IS NOT NULL)');
  });

  it('a rate that moved on approves nothing', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    await changeRate(9000);
    const { name } = await silver();
    const result = await decide(batchId);
    expect(result).toMatchObject({ ok: false, reason: 'stale' });
    expect(!result.ok && result.message).toContain(`Nothing was approved. These prices use ₹110 a gram for ${name}`);
    expect(!result.ok && result.message).toContain('now ₹90');
    expect(await statusesOf(batchId)).toEqual(['pending', 'pending']);
    expect(await priceOf(a.id)).toBe(130000);
    expect(ok(await decide(batchId, 'reject'))).toMatchObject({ done: 1, remaining: 0 });
  });

  it('approves the prices when the rate asked for has already been saved', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    await changeRate(11000);
    expect(await decide(batchId)).toMatchObject({ ok: true, done: 1, remaining: 0, skipped: [] });
    expect(await priceOf(a.id)).toBe(140000);
    expect((await rateRequestOf(batchId)).status).toBe('superseded');
  });

  it('a price of a batch with a waiting rate cannot be approved alone', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    const price = await priceRequestOf(batchId);
    expect(await decideRequest(f.owner, price.id, 'approve')).toMatchObject({ ok: false, message: TOGETHER });
    expect(ok(await decideRequests(f.owner, [price.id], 'approve'))).toMatchObject({ done: 0, skipped: [{ message: TOGETHER }] });
    expect(await statusesOf(batchId)).toEqual(['pending', 'pending']);
    // A price may be turned down on its own; the rate then has nothing waiting with it.
    ok(await decideRequest(f.owner, price.id, 'reject'));
    ok(await decideRequest(f.owner, (await rateRequestOf(batchId)).id, 'approve'));
  });

  it('a batch’s rate cannot be decided alone while its prices wait', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    const rate = await rateRequestOf(batchId);
    for (const decision of ['approve', 'reject'] as const) {
      expect(await decideRequest(f.owner, rate.id, decision)).toMatchObject({ ok: false, message: WITH_PRICES });
      expect(ok(await decideRequests(f.owner, [rate.id], decision))).toMatchObject({ done: 0, skipped: [{ message: WITH_PRICES }] });
    }
    expect(await statusesOf(batchId)).toEqual(['pending', 'pending']);
    expect((await silver()).ratePaisePerGram).toBe(10000);
  });

  it('a price replaced since is left out', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const batchId = await send([a.id, b.id]);
    ok(await savePrice(f.manager, { target: sizeTarget(a.id), expectedVersion: 2, typedPricePaise: 200000 }));
    expect(ok(await decide(batchId))).toMatchObject({ ok: true, done: 1, remaining: 0, skipped: [{ gone: true }] });
    expect([await priceOf(a.id), await priceOf(b.id)]).toEqual([130000, 140000]);
  });

  it('names a price that is out of date, leaves it waiting and approves the rest', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const batchId = await send([a.id, b.id]);
    await db.update(catalogProductSizes).set({ weightCentigrams: 1100 }).where(eq(catalogProductSizes.id, a.id));
    const result = ok(await decide(batchId));
    expect(result).toMatchObject({ done: 1, remaining: 0, skipped: [{ message: STALE_PRICE_MESSAGE }] });
    expect(result.skipped[0]!.name).toContain('One size');
    expect([await priceOf(a.id), await priceOf(b.id)]).toEqual([130000, 140000]);
    expect(await statusesOf(batchId)).toEqual(['approved', 'approved', 'pending']);
  });

  it('201 prices take two calls', async () => {
    const sizes: string[] = [];
    for (let index = 0; index < 201; index += 1) sizes.push((await calculatorSize()).id);
    const batchId = await send(sizes);
    expect(ok(await decide(batchId))).toMatchObject({ ok: true, done: 199, remaining: 2, skipped: [] });
    expect((await silver()).ratePaisePerGram).toBe(11000);
    expect(ok(await decide(batchId))).toMatchObject({ ok: true, done: 2, remaining: 0, skipped: [] });
    for (const id of [sizes[0]!, sizes[200]!]) expect(await priceOf(id)).toBe(140000);
  }, 240_000);

  it('saves none of the prices left when the rate changes between two calls', async () => {
    const sizes: string[] = [];
    for (let index = 0; index < 201; index += 1) sizes.push((await calculatorSize()).id);
    const batchId = await send(sizes);
    expect(ok(await decide(batchId))).toMatchObject({ done: 199, remaining: 2 });
    const waiting = (await requestsOf(batchId)).filter((request) => request.status === 'pending');
    await changeRate(9000);
    const second = ok(await decide(batchId));
    expect(second).toMatchObject({ done: 0, remaining: 0 });
    expect(second.skipped.map((one) => one.id).sort()).toEqual(waiting.map((request) => request.id).sort());
    for (const request of waiting) expect(await priceOf(request.targetId!)).toBe(130000);
  }, 240_000);

  it('decides once when two calls arrive together', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    const results = await Promise.all([decide(batchId), decide(batchId)]);
    expect(results.filter((result) => result.ok)).toMatchObject([{ ok: true, done: 1, remaining: 0, skipped: [] }]);
    expect(results.filter((result) => !result.ok)).toMatchObject([{ reason: 'already_decided' }]);
    const approved = and(eq(auditLogs.action, 'change_request.approved'), eq(auditLogs.entityId, (await priceRequestOf(batchId)).id));
    expect(await db.select().from(auditLogs).where(approved)).toHaveLength(1);
  });

  it('applies no rate when a second one is refused', async () => {
    const a = await calculatorSize();
    const { size: b } = await f.withSize(f.calculator({ tracking: 'count', silverCategoryId: otherSilverId }), { weightCentigrams: 1000 });
    ok(await savePrice(f.owner, { target: sizeTarget(b.id), expectedVersion: 1 }));
    const proposed = [
      { silverCategoryId: f.silverId, expectedVersion: 1, ratePaisePerGram: 11000 },
      { silverCategoryId: otherSilverId, expectedVersion: 1, ratePaisePerGram: 8000 },
    ];
    const batchId = crypto.randomUUID();
    const rows = ok(await listPriceReview(f.manager, { proposed })).rows.map((row) => ({
      target: row.target,
      expectedVersion: row.expectedVersion,
      expectedFinalPaise: row.calculated.ok ? row.calculated.finalPaise : 0,
    }));
    ok(await publishPrices(f.manager, { token: crypto.randomUUID(), rows, proposed, batchId }));
    // The one to be refused is taken last.
    await db.update(changeRequests).set({ createdAt: new Date(Date.now() + 60_000) }).where(eq(changeRequests.targetId, otherSilverId));
    await db.update(silverCategories).set({ ratePaisePerGram: 7500, version: 2 }).where(eq(silverCategories.id, otherSilverId));
    expect(await decide(batchId)).toMatchObject({ ok: false, reason: 'stale' });
    expect(await silver()).toMatchObject({ ratePaisePerGram: 10000, version: 1 });
    expect(await db.select().from(silverRateHistory).where(eq(silverRateHistory.categoryId, f.silverId))).toEqual([]);
    expect(await statusesOf(batchId)).toEqual(['pending', 'pending', 'pending', 'pending']);
    expect([await priceOf(a.id), await priceOf(b.id)]).toEqual([130000, 100000]);
  });

  it('rejecting rejects all', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    expect(await decideBatch(f.owner, { token: crypto.randomUUID(), batchId, ids: await seen(batchId), decision: 'reject', note: ' Too high ' })).toMatchObject({
      ok: true,
      done: 1,
      remaining: 0,
      skipped: [],
    });
    expect((await requestsOf(batchId)).map((request) => [request.status, request.note])).toEqual([
      ['rejected', 'Too high'],
      ['rejected', 'Too high'],
    ]);
    expect([(await silver()).ratePaisePerGram, await priceOf(a.id)]).toEqual([10000, 130000]);
  });

  it('approves nothing once the rate has been rejected, as a part-way rejection leaves it', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    await db.update(changeRequests).set({ status: 'rejected' }).where(eq(changeRequests.id, (await rateRequestOf(batchId)).id));
    const result = await decide(batchId);
    expect(!result.ok && result.message).toContain('that rate is no longer waiting and the rate is now ₹100');
    expect(await priceOf(a.id)).toBe(130000);
    expect(ok(await decide(batchId, 'reject'))).toMatchObject({ done: 1, remaining: 0 });
  });

  it('the same token twice decides once', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    const token = crypto.randomUUID();
    const first = ok(await decide(batchId, 'approve', token));
    expect(await decide(batchId, 'approve', token)).toEqual(first);
    expect(await decide(batchId, 'reject', token)).toMatchObject({ ok: false, reason: 'invalid_details' });
    const approved = and(eq(auditLogs.action, 'change_request.approved'), eq(auditLogs.entityId, (await priceRequestOf(batchId)).id));
    expect(await db.select().from(auditLogs).where(approved)).toHaveLength(1);
    expect(await decide(batchId)).toMatchObject({ ok: false, reason: 'already_decided' });
  });

  it('a Manager cannot decide, and nor is a wrong call accepted', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    expect(await decide(batchId, 'approve', crypto.randomUUID(), f.manager)).toMatchObject({ reason: 'forbidden' });
    // The role in the database decides, not the one on the viewer.
    expect(await decide(batchId, 'approve', crypto.randomUUID(), { ...f.manager, role: 'owner' })).toMatchObject({ reason: 'forbidden' });
    expect(await decide(NOWHERE)).toMatchObject({ reason: 'not_found' });
    expect(await decide('x')).toMatchObject({ reason: 'not_found' });
    expect(await decide(batchId, 'maybe' as Decision)).toMatchObject({ reason: 'invalid_decision' });
    expect(await decide(batchId, 'approve', 'x')).toMatchObject({ reason: 'invalid_details' });
    expect(await statusesOf(batchId)).toEqual(['pending', 'pending']);
  });
});

describe('two batches on one category', () => {
  it('from one Manager: the earlier one cannot be approved at its overtaken rate', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const first = await send([a.id, b.id], 11000);
    const second = await send([a.id], 12000);
    const { name } = await silver();
    const refused = await decide(first);
    expect(refused).toMatchObject({ ok: false, reason: 'stale' });
    expect(!refused.ok && refused.message).toContain(`use ₹110 a gram for ${name}`);
    expect(await priceOf(b.id)).toBe(130000);

    expect(ok(await decide(second))).toMatchObject({ done: 1, skipped: [] });
    expect([(await silver()).ratePaisePerGram, await priceOf(a.id), await priceOf(b.id)]).toEqual([12000, 150000, 130000]);
    // Still refused, at the new stored rate; it can be rejected.
    expect(await decide(first)).toMatchObject({ ok: false, reason: 'stale' });
    expect(ok(await decide(first, 'reject'))).toMatchObject({ done: 1, remaining: 0, skipped: [{ gone: true }] });
  });

  it('from two Managers at one rate: the earlier one is approvable once that rate is saved', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const other = await f.addPerson('manager');
    const first = await send([a.id], 11000);
    const second = await send([b.id], 11000, other);
    expect((await rateRequestOf(first)).status).toBe('superseded');
    expect(await decide(first)).toMatchObject({ ok: false, reason: 'stale' });
    ok(await decide(second));
    expect(ok(await decide(first))).toMatchObject({ ok: true, done: 1, remaining: 0, skipped: [] });
    expect([await priceOf(a.id), await priceOf(b.id)]).toEqual([140000, 140000]);
  });

  it('from two Managers at different rates: only the batch whose rate waits is approvable', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const other = await f.addPerson('manager');
    const first = await send([a.id], 11000);
    const second = await send([b.id], 12000, other);
    expect(await decide(first)).toMatchObject({ ok: false, reason: 'stale' });
    ok(await decide(second));
    expect(await decide(first)).toMatchObject({ ok: false, reason: 'stale' });
    expect([(await silver()).ratePaisePerGram, await priceOf(a.id), await priceOf(b.id)]).toEqual([12000, 130000, 150000]);
  });

  it('a name or charges edit request overtakes the rate, so nothing is approved', async () => {
    const a = await calculatorSize();
    const batchId = await send([a.id]);
    const row = await silver();
    ok(
      await saveCategory(f.manager, {
        id: row.id,
        expectedVersion: row.version,
        name: row.name,
        ratePaisePerGram: row.ratePaisePerGram,
        purity: row.purity,
        purityVerified: row.purityVerified,
        finish: row.finish,
        lines: [{ ...designLine, value: 40000 }],
        active: true,
      }),
    );
    expect(await decide(batchId)).toMatchObject({ ok: false, reason: 'stale' });
    expect(await priceOf(a.id)).toBe(130000);
    expect((await priceRequestOf(batchId)).status).toBe('pending');
  });
});

describe('what waits for the Owner', () => {
  it('marks the prices of a batch with a waiting rate, and counts the batch once', async () => {
    const first = await calculatorSize();
    const second = await calculatorSize();
    const before = ok(await countWaiting(f.owner)).count;
    const batchId = await send([first.id, second.id]);
    expect(ok(await countWaiting(f.owner)).count).toBe(before + 1);
    const listed = async () => ok(await listPendingRequests(f.owner)).requests.filter((request) => request.batchId === batchId);
    const prices = async () => (await listed()).filter((request) => request.targetType === 'size_price');
    expect((await prices()).map((request) => 'batchRate' in request && request.batchRate)).toEqual([true, true]);
    // Without the rate they are ordinary prices again, and still one batch.
    await db.update(changeRequests).set({ status: 'superseded' }).where(eq(changeRequests.id, (await rateRequestOf(batchId)).id));
    expect((await prices()).map((request) => 'batchRate' in request && request.batchRate)).toEqual([false, false]);
    expect(ok(await countWaiting(f.owner)).count).toBe(before + 1);
  });

  it('is counted only for someone who can approve', async () => {
    expect(await countWaiting(f.manager)).toMatchObject({ ok: false, reason: 'forbidden' });
  });
});

describe('only what the Owner saw is decided', () => {
  it('leaves waiting a price that joined the batch after the list was read', async () => {
    const first = await calculatorSize();
    const second = await calculatorSize();
    const batchId = await send([first.id]);
    const ids = await seen(batchId);
    await send([second.id], 11000, f.manager, batchId);
    expect(ok(await decide(batchId, 'approve', crypto.randomUUID(), f.owner, ids))).toMatchObject({ done: 1, remaining: 0, newer: 1, skipped: [] });
    expect(await priceOf(second.id)).toBe(second.priceFinalPaise);
    expect(await statusesOf(batchId)).toEqual(['approved', 'approved', 'pending']);
  });

  it('names a price replaced after the list was read, and approves neither the old nor the new', async () => {
    const first = await calculatorSize();
    const second = await calculatorSize();
    const batchId = await send([first.id, second.id]);
    const ids = await seen(batchId);
    const [old] = (await requestsOf(batchId)).filter((request) => request.targetId === first.id);
    ok(await savePrice(f.manager, { target: sizeTarget(first.id), expectedVersion: 2, typedPricePaise: 200000 }));
    const result = ok(await decide(batchId, 'approve', crypto.randomUUID(), f.owner, ids));
    expect(result).toMatchObject({ done: 1, remaining: 0, newer: 0, skipped: [{ id: old!.id, gone: true }] });
    expect(await priceOf(first.id)).toBe(first.priceFinalPaise);
  });

  it('binds the token to the list, and refuses a list that is not ids', async () => {
    const first = await calculatorSize();
    const second = await calculatorSize();
    const batchId = await send([first.id, second.id]);
    const ids = await seen(batchId);
    const token = crypto.randomUUID();
    ok(await decide(batchId, 'approve', token, f.owner, ids));
    expect(await decide(batchId, 'approve', token, f.owner, ids.slice(1))).toMatchObject({ ok: false, reason: 'invalid_details' });
    for (const bad of [[], ['x']]) {
      expect(await decide(batchId, 'approve', crypto.randomUUID(), f.owner, bad)).toMatchObject({ ok: false, reason: 'invalid_details' });
    }
  });

  it('does not count a request whose size is gone', async () => {
    const before = ok(await countWaiting(f.owner)).count;
    const [row] = await db
      .insert(changeRequests)
      .values({ targetType: 'size_price', targetId: NOWHERE, baseVersion: 1, before: null, after: { name: 'Gone' }, requestedBy: f.manager.id })
      .returning();
    expect(ok(await countWaiting(f.owner)).count).toBe(before);
    await db.delete(changeRequests).where(eq(changeRequests.id, row!.id));
  });
});

describe('a later send into the same batch', () => {
  /** What the second send asks for: the prices at the rate, into the batch already sent. */
  const again = async (sizeId: string, batchId: string) => {
    const proposed = [{ silverCategoryId: f.silverId, expectedVersion: (await silver()).version, ratePaisePerGram: 11000 }];
    const { rows } = ok(await listPriceReview(f.manager, { proposed }));
    const row = rows.find((one) => one.target.id === sizeId)!;
    const publish = [{ target: row.target, expectedVersion: row.expectedVersion, expectedFinalPaise: row.calculated.ok ? row.calculated.finalPaise : 0 }];
    return publishPrices(f.manager, { token: crypto.randomUUID(), rows: publish, proposed, batchId });
  };

  it('is approved as one with the first, at one rate', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const batchId = await send([a.id]);
    expect(await again(b.id, batchId)).toMatchObject({ ok: true, done: 1 });
    expect((await requestsOf(batchId)).filter((request) => request.targetType === 'silver_category')).toHaveLength(1);
    expect(await decide(batchId)).toMatchObject({ ok: true, done: 2, skipped: [] });
    for (const size of [a, b]) expect(await priceOf(size.id)).toBe(140000);
  });

  it('is refused once the Owner has sent the batch back', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const batchId = await send([a.id]);
    ok(await decide(batchId, 'reject'));
    expect(await again(b.id, batchId)).toMatchObject({ ok: false, reason: 'stale' });
  });

  it('is refused when the category changed since the rate was asked, which could never be approved', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const batchId = await send([a.id]);
    await changeRate(9000);
    await changeRate(10000);
    expect(await again(b.id, batchId)).toMatchObject({ ok: false, reason: 'stale' });
    expect(await statusesOf(batchId)).toEqual(['pending', 'pending']);
  });
});

describe('the rates waiting', () => {
  const waiting = async (viewer: Viewer = f.manager) => ok(await listWaitingRates(viewer)).waiting;

  it('names the rate asked for, until it is decided or can no longer be applied', async () => {
    const a = await calculatorSize();
    expect((await waiting())[f.silverId]).toBeUndefined();
    const batchId = await send([a.id]);
    expect((await waiting())[f.silverId]).toBe(11000);
    ok(await decide(batchId));
    expect((await waiting())[f.silverId]).toBeUndefined();
    await send([a.id], 12000);
    await changeRate(9000);
    expect((await waiting())[f.silverId]).toBeUndefined();
  });

  it('is not for an Editor', async () => {
    expect(await listWaitingRates(f.editor)).toMatchObject({ ok: false, reason: 'forbidden' });
  });
});

describe('a batch overtaken by a newer request', () => {
  const listed = async (batchId: string) =>
    ok(await listPendingRequests(f.owner)).requests.filter((request) => request.batchId === batchId);

  it('is marked when the newer one asks for the same rate, and is approvable after it', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const older = await send([a.id]);
    const newer = await send([b.id], 11000, await f.addPerson('manager'));
    expect(await listed(older)).toMatchObject([{ stale: true, overtaken: true }]);
    ok(await decide(newer));
    expect(await listed(older)).toMatchObject([{ stale: false }]);
  });

  it('is not marked when the newer one asks for another rate', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const older = await send([a.id]);
    await send([b.id], 12000);
    expect((await listed(older))[0]).toMatchObject({ stale: true });
    expect((await listed(older))[0]).not.toHaveProperty('overtaken', true);
  });
});
