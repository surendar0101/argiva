// Rate changes: proposed rates, the Owner's save and a Manager's batch. Runs against the throwaway Postgres.
import { changeRequests, silverCategories, silverRateHistory } from '@argiva/db';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogFixtures, db, designLine, ok } from '../../../test/catalog-fixtures';
import { OTHER_RATE_WAITING } from '../../lib/refusal-messages';
import { saveCategory } from './categories';
import { listPendingRequests } from './change-requests';
import { listPriceReview, publishPrices, type PublishRow, type ReviewRow } from './price-review';
import { savePrice, type PriceTarget } from './prices';
import { saveRates, type ProposedRate } from './rate-change';

const f = catalogFixtures('rate-change');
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
  await f.tearDown();
});
beforeEach(() => f.emptyCatalog());
afterEach(async () => {
  // `emptyCatalog` does not know of rate requests.
  await db.delete(changeRequests).where(inArray(changeRequests.targetId, [f.silverId, otherSilverId]));
  await db.delete(silverRateHistory).where(inArray(silverRateHistory.categoryId, [f.silverId, otherSilverId]));
  await db.update(silverCategories).set({ ratePaisePerGram: 10000, lines: [designLine], version: 1 }).where(eq(silverCategories.id, f.silverId));
  await db.update(silverCategories).set({ ratePaisePerGram: 7000, version: 1 }).where(eq(silverCategories.id, otherSilverId));
});

const sizeTarget = (id: string): PriceTarget => ({ type: 'size', id });
/** Rs 100 a gram, 10 g and a Rs 300 charge: Rs 1300 saved. */
async function calculatorSize() {
  const { size } = await f.withSize(f.calculator({ tracking: 'count' }), { weightCentigrams: 1000 });
  ok(await savePrice(f.owner, { target: sizeTarget(size.id), expectedVersion: 1 }));
  return f.size(size.id);
}
const proposed = (ratePaisePerGram = 11000, silverCategoryId = f.silverId, expectedVersion = 1): ProposedRate => ({
  silverCategoryId,
  expectedVersion,
  ratePaisePerGram,
});
const review = async (rates: ProposedRate[] = [proposed()]) => ok(await listPriceReview(f.manager, { proposed: rates })).rows;
const publishRow = (row: ReviewRow): PublishRow => ({
  target: row.target,
  expectedVersion: row.expectedVersion,
  expectedFinalPaise: row.calculated.ok ? row.calculated.finalPaise : 0,
});
const rate = async (id = f.silverId) => (await db.select().from(silverCategories).where(eq(silverCategories.id, id)))[0]!;
const pending = async () => db.select().from(changeRequests).where(eq(changeRequests.status, 'pending'));
const send = (rows: PublishRow[], batchId: string, over: Partial<Parameters<typeof publishPrices>[1]> = {}) =>
  publishPrices(f.manager, { token: crypto.randomUUID(), rows, proposed: [proposed()], batchId, ...over });
/** Someone else saves the rate, as the silver category screen does. */
const changeRate = async (ratePaisePerGram: number) => {
  const row = await rate();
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

describe('a proposed rate', () => {
  it("prices the review for a Manager's proposed rate and stores nothing", async () => {
    const size = await calculatorSize();
    const rows = await review();
    expect(rows.map((row) => row.target.id)).toEqual([size.id]);
    expect(rows[0]!.calculated).toMatchObject({ ok: true, finalPaise: 140000 });
    expect((await rate()).ratePaisePerGram).toBe(10000);
  });

  it('stores one batch when published, and changes no price or rate', async () => {
    const a = await calculatorSize();
    const b = await calculatorSize();
    const batchId = crypto.randomUUID();
    const result = ok(await send((await review()).map(publishRow), batchId));
    expect(result).toMatchObject({ mode: 'requested', done: 2, skipped: [] });
    const requests = await pending();
    expect(requests.map((request) => request.targetType).sort()).toEqual(['silver_category', 'size_price', 'size_price']);
    expect(requests.every((request) => request.batchId === batchId)).toBe(true);
    expect(requests.find((request) => request.targetType === 'silver_category')).toMatchObject({
      targetId: f.silverId,
      baseVersion: 1,
      after: { ratePaisePerGram: 11000 },
    });
    for (const size of [a, b]) expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 130000, priceVersion: 2 });
    expect(await rate()).toMatchObject({ ratePaisePerGram: 10000, version: 1 });
  });

  it('joins a second chunk to the same batch with no second rate request', async () => {
    await calculatorSize();
    await calculatorSize();
    const rows = (await review()).map(publishRow);
    const batchId = crypto.randomUUID();
    ok(await send([rows[0]!], batchId));
    ok(await send([rows[1]!], batchId));
    const requests = await pending();
    expect(requests.filter((request) => request.targetType === 'silver_category')).toHaveLength(1);
    expect(requests).toHaveLength(3);
    expect(requests.every((request) => request.batchId === batchId)).toBe(true);
  });

  it('moves a price already asked for on its own into the batch, so it is not left without its rate', async () => {
    const size = await calculatorSize();
    const rows = (await review()).map(publishRow);
    const first = crypto.randomUUID();
    ok(await send(rows, first));
    const second = crypto.randomUUID();
    expect(ok(await send(rows, second))).toMatchObject({ done: 1, skipped: [] });
    expect((await pending()).map((request) => request.batchId)).toEqual([second, second]);
    expect((await pending()).some((request) => request.targetId === size.id)).toBe(true);
  });

  it('refuses a batch that was already decided, and one that is somebody else’s', async () => {
    await calculatorSize();
    const rows = (await review()).map(publishRow);
    const batchId = crypto.randomUUID();
    ok(await send(rows, batchId));
    const other = await f.addPerson('manager');
    expect(await publishPrices(other, { token: crypto.randomUUID(), rows, proposed: [proposed()], batchId })).toMatchObject({
      reason: 'invalid_details',
    });
    await db.update(changeRequests).set({ status: 'rejected' }).where(eq(changeRequests.batchId, batchId));
    expect(await send(rows, batchId)).toMatchObject({ ok: false, reason: 'stale' });
    expect(await pending()).toEqual([]);
  });

  it('refuses the whole call when a rate changed meanwhile, and says who and when', async () => {
    await calculatorSize();
    const rows = (await review()).map(publishRow);
    await changeRate(9000);
    const [history] = await db.select().from(silverRateHistory).where(eq(silverRateHistory.categoryId, f.silverId));
    const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(history!.changedAt);
    const { name } = await rate();
    const result = await send(rows, crypto.randomUUID());
    expect(result).toMatchObject({
      ok: false,
      reason: 'stale',
      message: `The rate for ${name} changed to ₹90 at ${time} (${f.owner.name}). Look again.`,
      clashes: [{ silverCategoryId: f.silverId, name, ratePaisePerGram: 9000, by: f.owner.name, at: history!.changedAt }],
    });
    expect(await pending()).toEqual([]);
    expect(await listPriceReview(f.manager, { proposed: [proposed()] })).toMatchObject({ ok: false, reason: 'stale' });
  });

  it('does not say the rate changed when only the charges did', async () => {
    await calculatorSize();
    const rows = (await review()).map(publishRow);
    const row = await rate();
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
    expect(await send(rows, crypto.randomUUID())).toMatchObject({
      reason: 'stale',
      message: `${row.name} was changed. Look again.`,
      clashes: [{ silverCategoryId: f.silverId, rateChanged: false }],
    });
  });

  it('gives the date of a rate change that was not today', async () => {
    await calculatorSize();
    const rows = (await review()).map(publishRow);
    await changeRate(9000);
    const at = new Date('2020-03-04T05:11:00Z');
    await db.update(silverRateHistory).set({ changedAt: at }).where(eq(silverRateHistory.categoryId, f.silverId));
    await db.update(silverCategories).set({ updatedAt: at }).where(eq(silverCategories.id, f.silverId));
    const { name } = await rate();
    expect(await send(rows, crypto.randomUUID())).toMatchObject({
      message: `The rate for ${name} changed to ₹90 on 4 Mar 2020 at 10:41 (${f.owner.name}). Look again.`,
      clashes: [{ rateChanged: true }],
    });
  });

  it("files no rate request, and leaves a colleague's alone, when no price is asked for", async () => {
    await calculatorSize();
    const rows = (await review()).map(publishRow);
    const other = await f.addPerson('manager');
    const theirs = crypto.randomUUID();
    ok(await publishPrices(other, { token: crypto.randomUUID(), rows, proposed: [proposed(12000)], batchId: theirs }));
    // Their price is replaced by nothing: every row here is refused as seen at another price.
    const before = await pending();
    const unseen = rows.map((row) => ({ ...row, expectedFinalPaise: 1 }));
    expect(ok(await send(unseen, crypto.randomUUID()))).toMatchObject({ done: 0 });
    expect(await pending()).toEqual(before);
  });

  it('files no rate request when a row only takes back an own request', async () => {
    // A typed price does not depend on the rate, so sending the saved one only withdraws the request.
    const { size } = await f.withSize(f.draft());
    ok(await savePrice(f.owner, { target: sizeTarget(size.id), expectedVersion: 1, typedPricePaise: 80000 }));
    ok(await savePrice(f.manager, { target: sizeTarget(size.id), expectedVersion: 2, typedPricePaise: 90000 }));
    const row = { target: sizeTarget(size.id), expectedVersion: 2, expectedFinalPaise: 80000 };
    expect(ok(await send([row], crypto.randomUUID()))).toMatchObject({ done: 1, skipped: [] });
    expect(await pending()).toEqual([]);
  });

  it('refuses a later chunk that leaves out a rate the batch already asked for', async () => {
    await calculatorSize();
    await calculatorSize();
    const rows = (await review()).map(publishRow);
    const batchId = crypto.randomUUID();
    ok(await send([rows[0]!], batchId));
    for (const proposed of [undefined, [], [{ silverCategoryId: otherSilverId, expectedVersion: 1, ratePaisePerGram: 7500 }]]) {
      expect(await send([rows[1]!], batchId, { proposed })).toMatchObject({ ok: false, reason: 'invalid_details' });
    }
    expect(await pending()).toHaveLength(2);
  });

  describe('joining a batch with some or more of its rates', () => {
    const other = (ratePaisePerGram = 7500) => proposed(ratePaisePerGram, otherSilverId);
    /** A batch asking both rates, and a row to send into it. */
    async function both() {
      await calculatorSize();
      await calculatorSize();
      const rows = (await review()).map(publishRow);
      const batchId = crypto.randomUUID();
      ok(await send([rows[0]!], batchId, { proposed: [proposed(), other()] }));
      return { rows, batchId };
    }
    const asked = async () => (await pending()).filter((request) => request.targetType === 'silver_category');

    it('takes a chunk with only some of them, and asks for nothing again', async () => {
      const { rows, batchId } = await both();
      expect(await send([rows[1]!], batchId)).toMatchObject({ ok: true, done: 1 });
      expect(await asked()).toHaveLength(2);
      expect((await pending()).every((request) => request.batchId === batchId)).toBe(true);
    });

    it('takes a chunk with more of them, and asks for the new one', async () => {
      await calculatorSize();
      await calculatorSize();
      const rows = (await review()).map(publishRow);
      const batchId = crypto.randomUUID();
      ok(await send([rows[0]!], batchId));
      expect(await send([rows[1]!], batchId, { proposed: [proposed(), other()] })).toMatchObject({ ok: true, done: 1 });
      expect(await asked()).toHaveLength(2);
    });

    it('refuses another rate for a shared type', async () => {
      const { rows, batchId } = await both();
      expect(await send([rows[1]!], batchId, { proposed: [proposed(), other(7600)] })).toEqual({ ok: false, reason: 'stale', message: OTHER_RATE_WAITING });
    });

    it('takes the corrected rate after a lost answer, in a new batch', async () => {
      await calculatorSize();
      await calculatorSize();
      const rows = (await review()).map(publishRow);
      const first = crypto.randomUUID();
      ok(await send([rows[0]!], first));
      // Saved, but the answer is lost: the tab still thinks the batch asks only the first rate.
      ok(await send([rows[1]!], first, { proposed: [proposed(), other(8000)] }));
      const corrected = [proposed(), other(8100)];
      expect(await send([rows[1]!], first, { proposed: corrected })).toEqual({ ok: false, reason: 'stale', message: OTHER_RATE_WAITING });
      const second = crypto.randomUUID();
      expect(await send([rows[1]!], second, { proposed: corrected })).toMatchObject({ ok: true, done: 1 });
      const ofBatch = async (batchId: string) => (await pending()).filter((request) => request.batchId === batchId);
      // The new rates replace the old ones; the price not sent again stays on the older card, without a rate.
      expect((await ofBatch(first)).map((request) => request.targetId)).toEqual([rows[0]!.target.id]);
      expect((await ofBatch(second)).filter((request) => request.targetType === 'silver_category')).toHaveLength(2);
      const card = ok(await listPendingRequests(f.owner)).requests.filter((request) => request.batchId === first);
      expect(card).toMatchObject([{ stale: true, overtaken: true, batchRate: false }]);
      // Sent again, as the screen offers it, the older card goes.
      expect(await send([rows[0]!], second, { proposed: corrected })).toMatchObject({ ok: true, done: 1 });
      expect(await ofBatch(first)).toEqual([]);
    });

    it('refuses once a rate left out was decided, or its category changed', async () => {
      const { rows, batchId } = await both();
      await db.update(silverCategories).set({ version: 2 }).where(eq(silverCategories.id, otherSilverId));
      expect(await send([rows[1]!], batchId)).toMatchObject({ ok: false, reason: 'stale' });
      await db.update(silverCategories).set({ version: 1 }).where(eq(silverCategories.id, otherSilverId));
      await db.update(changeRequests).set({ status: 'rejected' }).where(eq(changeRequests.targetId, otherSilverId));
      expect(await send([rows[1]!], batchId)).toMatchObject({ ok: false, reason: 'stale' });
    });
  });

  it('publishes once for the same token sent twice', async () => {
    await calculatorSize();
    const rows = (await review()).map(publishRow);
    const input = { token: crypto.randomUUID(), rows, proposed: [proposed()], batchId: crypto.randomUUID() };
    const [first, second] = await Promise.all([publishPrices(f.manager, input), publishPrices(f.manager, input)]);
    expect(ok(first)).toMatchObject({ done: 1, skipped: [] });
    expect(second).toEqual(first);
    expect(await pending()).toHaveLength(2);
  });

  it('is refused from an Owner, a Catalog Editor, without a batch id, and with bad values', async () => {
    await calculatorSize();
    const rows = (await review()).map(publishRow);
    const batchId = crypto.randomUUID();
    expect(await publishPrices(f.owner, { token: crypto.randomUUID(), rows, proposed: [proposed()], batchId })).toMatchObject({ reason: 'forbidden' });
    expect(await publishPrices(f.editor, { token: crypto.randomUUID(), rows, proposed: [proposed()], batchId })).toMatchObject({ reason: 'forbidden' });
    expect(await listPriceReview(f.editor, { proposed: [proposed()] })).toMatchObject({ reason: 'forbidden' });
    expect(await publishPrices(f.manager, { token: crypto.randomUUID(), rows, proposed: [proposed()] })).toMatchObject({ reason: 'invalid_details' });
    for (const bad of [[proposed(0)], [proposed(11000.5)], [proposed(), proposed()], [{ ...proposed(), silverCategoryId: 'x' }]]) {
      expect(await send(rows, batchId, { proposed: bad })).toMatchObject({ ok: false });
    }
    expect(await send(rows, 'x')).toMatchObject({ reason: 'invalid_details' });
    expect(await send(rows, batchId, { token: 'x' })).toMatchObject({ reason: 'invalid_details' });
    expect(await pending()).toEqual([]);
  });
});

describe('saving rates', () => {
  const save = (rates: ProposedRate[], viewer = f.owner, token: string = crypto.randomUUID()) => saveRates(viewer, { token, rates });

  it('saves them all, records each, and changes no price', async () => {
    const size = await calculatorSize();
    expect(ok(await save([proposed(), proposed(7500, otherSilverId)]))).toMatchObject({ saved: 2 });
    expect(await rate()).toMatchObject({ ratePaisePerGram: 11000, version: 2 });
    expect(await rate(otherSilverId)).toMatchObject({ ratePaisePerGram: 7500, version: 2 });
    expect(await db.select().from(silverRateHistory).where(eq(silverRateHistory.categoryId, f.silverId))).toMatchObject([
      { oldRatePaisePerGram: 10000, newRatePaisePerGram: 11000, changedBy: f.owner.id },
    ]);
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 130000, priceVersion: 2 });
  });

  it('is all or none: one clash leaves both rates and returns the clash', async () => {
    await changeRate(9000);
    const result = await save([proposed(7500, otherSilverId), proposed()]);
    expect(result).toMatchObject({ ok: false, reason: 'stale', clashes: [{ silverCategoryId: f.silverId, ratePaisePerGram: 9000 }] });
    expect((result as { clashes: unknown[] }).clashes).toHaveLength(1);
    expect((await rate(otherSilverId)).ratePaisePerGram).toBe(7000);
    expect((await rate()).ratePaisePerGram).toBe(9000);
  });

  it('answers the same token again without saving twice', async () => {
    const token = crypto.randomUUID();
    ok(await save([proposed()], f.owner, token));
    expect(ok(await save([proposed()], f.owner, token))).toMatchObject({ saved: 1 });
    expect((await rate()).version).toBe(2);
  });

  it('is for the Owner only', async () => {
    for (const viewer of [f.manager, f.editor, f.support]) {
      expect(await save([proposed()], viewer)).toMatchObject({ ok: false, reason: 'forbidden' });
    }
    expect(await save([])).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect((await rate()).ratePaisePerGram).toBe(10000);
  });
});
