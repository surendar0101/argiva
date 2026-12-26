// Reviewing, publishing and batch-approving prices. Runs against the throwaway Postgres (pnpm test:integration).
import { catalogPieces, catalogProductSizes, changeRequests, pricingSettings, silverCategories, silverRateHistory, users } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogFixtures, db, designLine, ok } from '../../../test/catalog-fixtures';
import { MESSAGES } from '../../lib/refusal-messages';
import { saveCategory } from './categories';
import { decideRequest, decideRequests } from './change-requests';
import { countPriceReview, listPieceRatePrices, listPriceReview, publishPrices, type PublishRow, type ReviewRow } from './price-review';
import { savePrice, type PriceTarget } from './prices';
import type { AuditTransaction } from './audit';
import type { PricingDeps } from './pricing-shared';

const f = catalogFixtures('price-review');
beforeAll(() => f.setUp());
afterAll(() => f.tearDown());
beforeEach(() => f.emptyCatalog());
afterEach(async () => {
  await db.delete(pricingSettings);
  await db.delete(silverRateHistory).where(eq(silverRateHistory.categoryId, f.silverId));
  await db.update(silverCategories).set({ ratePaisePerGram: 10000, lines: [designLine], active: true }).where(eq(silverCategories.id, f.silverId));
});

const sizeTarget = (id: string): PriceTarget => ({ type: 'size', id });
const pieceTarget = (id: string): PriceTarget => ({ type: 'piece', id });
const setRate = (ratePaisePerGram: number) =>
  db.update(silverCategories).set({ ratePaisePerGram }).where(eq(silverCategories.id, f.silverId));
const gstOn = () => db.insert(pricingSettings).values({ id: 1, gstEnabled: true, gstRateBasisPoints: 300, gstNumber: 'X' });
const save = async (target: PriceTarget, expectedVersion: number, typedPricePaise?: number) =>
  ok(await savePrice(f.owner, { target, expectedVersion, ...(typedPricePaise === undefined ? {} : { typedPricePaise }) }));

/** Rs 100 a gram, 10 g and a Rs 300 charge: Rs 1300 saved. */
async function calculatorSize(over: Parameters<typeof f.addSize>[1] = {}, typed?: number) {
  const { product, size } = await f.withSize(f.calculator({ tracking: 'count' }), { weightCentigrams: 1000, ...over });
  await save(sizeTarget(size.id), 1, typed);
  return { product, size: await f.size(size.id) };
}
async function calculatorPiece() {
  const { product, size } = await f.withSize(f.calculator());
  const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price', weightCentigrams: 1000 });
  await save(pieceTarget(piece.id), 1);
  return { product, size, piece: await f.piece(piece.id) };
}
/** A piece-rate piece at Rs 800. */
async function rateSize() {
  const { product, size } = await f.withSize(f.draft());
  await save(sizeTarget(size.id), 1, 80000);
  return { product, size: await f.size(size.id) };
}
async function ratePiece(draft = f.draft()) {
  const { product, size } = await f.withSize(draft);
  const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price', weightCentigrams: null });
  await save(pieceTarget(piece.id), 1, 80000);
  return { product, size, piece: await f.piece(piece.id) };
}

const publish = (viewer: Parameters<typeof publishPrices>[0], rows: PublishRow[]) =>
  publishPrices(viewer, { token: crypto.randomUUID(), rows });
const review = async (viewer = f.owner) => ok(await listPriceReview(viewer)).rows;
const rowFor = (rows: ReviewRow[], id: string) => rows.find((row) => row.target.id === id);
const finalOf = (row: ReviewRow) => (row.calculated.ok ? row.calculated.finalPaise : 0);
/** What the screen sends for a ticked row. */
const publishRow = (row: ReviewRow, over: Partial<PublishRow> = {}): PublishRow => ({
  target: row.target,
  expectedVersion: row.expectedVersion,
  expectedFinalPaise: finalOf(row),
  ...over,
});

describe('listing the prices to review', () => {
  it('lists calculator prices after a rate change, not piece-rate ones, and nothing before', async () => {
    const { size } = await calculatorSize();
    const { piece } = await calculatorPiece();
    const { piece: rate } = await ratePiece();
    expect(await review()).toEqual([]);
    expect(ok(await countPriceReview(f.owner))).toMatchObject({ count: 0 });
    // The screen words its prices by whether GST is on, as read at the same moment.
    expect(ok(await listPriceReview(f.owner)).gst).toEqual({ enabled: false, rateBasisPoints: 300 });
    await setRate(11000);
    const rows = await review();
    expect(rows.map((row) => row.target.id).sort()).toEqual([size.id, piece.id].sort());
    expect(rowFor(rows, rate.id)).toBeUndefined();
    const sizeRow = rowFor(rows, size.id)!;
    expect(sizeRow).toMatchObject({
      target: { type: 'size', id: size.id },
      expectedVersion: 2,
      productName: 'Kada',
      label: 'One size',
      shopCategoryId: f.categoryId,
      silverCategoryId: f.silverId,
      method: 'calculator',
      handSet: false,
      selected: true,
      waitingRequest: false,
      now: { finalPaise: 130000 },
      calculated: { ok: true, finalPaise: 140000 },
      kept: null,
    });
    expect(rowFor(rows, piece.id)).toMatchObject({ label: `Piece ${piece.code}` });
    expect(ok(await countPriceReview(f.manager))).toMatchObject({ count: 2 });
  });

  it('leaves out archived products and sold or withdrawn pieces', async () => {
    const { product } = await calculatorSize();
    const sold = await calculatorPiece();
    const withdrawn = await calculatorPiece();
    await setRate(11000);
    await f.setState(product.id, 'archived');
    await db.update(catalogPieces).set({ state: 'sold' }).where(eq(catalogPieces.id, sold.piece.id));
    await db.update(catalogPieces).set({ state: 'withdrawn' }).where(eq(catalogPieces.id, withdrawn.piece.id));
    expect(await review()).toEqual([]);
  });

  it('lists piece-rate prices when GST is switched on', async () => {
    const { piece } = await ratePiece();
    const { size } = await rateSize();
    await gstOn();
    const rows = await review();
    expect(rows.map((row) => row.target.id).sort()).toEqual([piece.id, size.id].sort());
    expect(rowFor(rows, piece.id)).toMatchObject({ method: 'piece_rate', silverCategoryId: null, now: { finalPaise: 80000 }, calculated: { ok: true, finalPaise: 82400 }, selected: true });
  });

  it('lists a hand-set price only when what it was worked out from changed, unticked, with the kept price', async () => {
    const { size } = await calculatorSize({}, 125000);
    expect(await review()).toEqual([]);
    await gstOn();
    const [row] = await review();
    expect(row).toMatchObject({ target: { id: size.id }, handSet: true, selected: false, calculated: { ok: true }, kept: { ok: true, chosenPaise: 125000, finalPaise: 128800 } });
  });

  it('lists a price that cannot be worked out, with the reason, and not ticked', async () => {
    const { size } = await calculatorSize();
    await db.update(catalogProductSizes).set({ weightCentigrams: null }).where(eq(catalogProductSizes.id, size.id));
    const [row] = await review();
    expect(row).toMatchObject({ target: { id: size.id }, selected: false, calculated: { ok: false, reason: 'missing_weight' } });
  });

  it('says when another request for the row is waiting', async () => {
    const { size } = await calculatorSize();
    await setRate(11000);
    ok(await savePrice(f.manager, { target: sizeTarget(size.id), expectedVersion: 2, typedPricePaise: 120000 }));
    expect((await review())[0]).toMatchObject({ waitingRequest: true });
  });

  it('is for the Owner and a Manager only', async () => {
    for (const viewer of [f.editor, f.support]) {
      expect(await listPriceReview(viewer)).toMatchObject({ ok: false, reason: 'forbidden' });
      expect(await countPriceReview(viewer)).toMatchObject({ ok: false, reason: 'forbidden' });
      expect(await listPieceRatePrices(viewer)).toMatchObject({ ok: false, reason: 'forbidden' });
    }
  });

  it('reads in a fixed number of queries, however many rows', async () => {
    let queries = 0;
    const countQueries = (tx: AuditTransaction): AuditTransaction =>
      new Proxy(tx, {
        get(inner, name) {
          const value: unknown = Reflect.get(inner, name, inner);
          if (typeof value !== 'function') return value;
          const call = value as (...args: unknown[]) => unknown;
          return (...args: unknown[]) => {
            if (['select', 'insert', 'update', 'delete', 'execute', '$count'].includes(String(name))) queries += 1;
            return call.apply(inner, args);
          };
        },
      });
    const counting = (): PricingDeps => ({
      db: {
        transaction: (work: (tx: AuditTransaction) => Promise<unknown>) => db.transaction((tx) => work(countQueries(tx))),
      } as unknown as PricingDeps['db'],
    });
    await calculatorSize();
    await calculatorPiece();
    await setRate(11000);
    queries = 0;
    expect(ok(await listPriceReview(f.owner, {}, counting())).rows).toHaveLength(2);
    const few = queries;
    for (let i = 0; i < 4; i += 1) {
      await calculatorSize();
      await calculatorPiece();
    }
    await ratePiece();
    await setRate(12000);
    queries = 0;
    expect(ok(await listPriceReview(f.owner, {}, counting())).rows).toHaveLength(10);
    expect(queries).toBe(few);
  });
});

describe('listing piece-rate prices', () => {
  it('lists the sizes and for-sale pieces of piece-rate products that have a price, and the rounding rule', async () => {
    const { size } = await rateSize();
    const { piece } = await ratePiece();
    const { piece: sold } = await ratePiece();
    await db.update(catalogPieces).set({ state: 'sold' }).where(eq(catalogPieces.id, sold.id));
    const { size: unpriced } = await f.withSize(f.draft());
    const { product: weighed } = await calculatorSize();
    const { product: archived } = await ratePiece();
    await f.setState(archived.id, 'archived');
    const { product: gone } = await calculatorSize();
    await f.setState(gone.id, 'archived');
    const result = ok(await listPieceRatePrices(f.manager));
    // Priced from the weight: the calculator product, not the archived one nor any piece-rate one.
    expect(result.workedOut).toEqual([weighed.id]);
    expect(result.rounding).toEqual({ stepPaise: 100, mode: 'nearest' });
    // The screen works out the customer's price with today's rounding and GST.
    expect(result.gst).toEqual({ enabled: false, rateBasisPoints: 300 });
    const ids = result.rows.map((row) => row.target.id);
    expect(ids).toContain(size.id);
    expect(ids).toContain(piece.id);
    expect(ids).not.toContain(sold.id);
    expect(ids).not.toContain(unpriced.id);
    // The size of a piece-rate product of its own is listed too; the calculator and archived products are not.
    expect(result.rows.every((row) => row.now.input.method === 'piece_rate')).toBe(true);
    expect(result.rows.find((row) => row.target.id === piece.id)).toMatchObject({
      expectedVersion: 2,
      productName: 'Toe ring',
      shopCategoryId: f.categoryId,
      label: `Piece ${piece.code}`,
      now: { beforeGstPaise: 80000 },
    });
  });
});

describe('publishing prices', () => {
  it('saves the ticked rows, audits each as price.saved and leaves the rest', async () => {
    const { size } = await calculatorSize();
    const { piece } = await calculatorPiece();
    await setRate(11000);
    const rows = await review();
    const result = ok(await publish(f.owner, [publishRow(rowFor(rows, size.id)!)]));
    expect(result).toMatchObject({ mode: 'applied', done: 1, skipped: [] });
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 140000, priceVersion: 3, pricedBy: f.owner.id });
    expect((await f.audit(size.id)).at(-1)).toMatchObject({ action: 'price.saved', userId: f.owner.id, details: { fromFinalPaise: 130000, toFinalPaise: 140000 } });
    expect(await f.piece(piece.id)).toMatchObject({ priceFinalPaise: 130000, priceVersion: 2 });
    expect((await review()).map((row) => row.target.id)).toEqual([piece.id]);
  });

  it('is not needed to save a rate: saving it alone changes no price', async () => {
    const { size } = await calculatorSize();
    await setRate(11000);
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 130000, priceVersion: 2 });
  });

  it("makes one request per row for a Manager and changes no price", async () => {
    const { size } = await calculatorSize();
    const { piece } = await calculatorPiece();
    await setRate(11000);
    const rows = await review(f.manager);
    const result = ok(await publish(f.manager, rows.map((row) => publishRow(row))));
    expect(result).toMatchObject({ mode: 'requested', done: 2, skipped: [] });
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 130000, priceVersion: 2 });
    expect(await f.piece(piece.id)).toMatchObject({ priceFinalPaise: 130000, priceVersion: 2 });
    const requests = await db.select().from(changeRequests).where(eq(changeRequests.status, 'pending'));
    expect(requests.filter((request) => [size.id, piece.id].includes(request.targetId!))).toHaveLength(2);
    expect((await review(f.manager)).every((row) => row.waitingRequest)).toBe(true);
  });

  it('refuses a Catalog Editor, support and a deactivated person', async () => {
    const { size } = await calculatorSize();
    await setRate(11000);
    const [row] = await review();
    for (const viewer of [f.editor, f.support]) {
      expect(await publish(viewer, [publishRow(row!)])).toMatchObject({ ok: false, reason: 'forbidden' });
    }
    const gone = await f.addPerson('owner');
    await db.update(users).set({ active: false }).where(eq(users.id, gone.id));
    expect(await publish(gone, [publishRow(row!)])).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 130000 });
  });

  it('skips and names a row that sold, was archived, repriced or whose rate changed again, and publishes the rest', async () => {
    const sizeA = await calculatorSize();
    const pieceB = await calculatorPiece();
    const pieceC = await calculatorPiece();
    const archived = await calculatorSize();
    const repriced = await calculatorSize();
    const rate = await ratePiece();
    await gstOn();
    const rows = await review();
    expect(rows).toHaveLength(6);
    // After the review: a piece sells, a product is archived, a price is saved by someone else.
    await db.update(catalogPieces).set({ state: 'sold' }).where(eq(catalogPieces.id, pieceB.piece.id));
    await f.setState(archived.product.id, 'archived');
    await save(sizeTarget(repriced.size.id), 2, 111000);
    await db.update(silverCategories).set({ ratePaisePerGram: 12000 }).where(eq(silverCategories.id, f.silverId));
    const result = ok(await publish(f.owner, rows.map((row) => publishRow(row))));
    // Only the piece-rate row does not depend on the rate or a change made since.
    expect(result.done).toBe(1);
    expect(await f.piece(rate.piece.id)).toMatchObject({ priceFinalPaise: 82400 });
    expect(result.skipped.map((entry) => entry.target.id).sort()).toEqual(
      [sizeA.size.id, pieceB.piece.id, pieceC.piece.id, archived.size.id, repriced.size.id].sort(),
    );
    const skipped = (id: string) => result.skipped.find((entry) => entry.target.id === id)!;
    expect(skipped(pieceB.piece.id).message).toMatch(/sold|withdrawn|no longer for sale/i);
    expect(skipped(pieceB.piece.id).name).toContain(pieceB.piece.code);
    expect(skipped(archived.size.id).message).toBe(MESSAGES.archived);
    expect(skipped(sizeA.size.id).name).toContain('Kada');
    expect(skipped(sizeA.size.id).message).toBe('This price changed while you were looking. Review it again.');
    expect(skipped(repriced.size.id).message).toContain('Review it again');
    // Nothing of the skipped rows was written.
    expect(await f.size(sizeA.size.id)).toMatchObject({ priceFinalPaise: 130000, priceVersion: 2 });
    expect(await f.size(repriced.size.id)).toMatchObject({ priceBeforeGstPaise: 111000 });
  });

  it('changes nothing the second time the same rows are published, and says so', async () => {
    const { size } = await calculatorSize();
    const { piece } = await ratePiece();
    await setRate(11000);
    await gstOn();
    const rows = (await review()).map((row) => publishRow(row));
    expect(ok(await publish(f.owner, rows))).toMatchObject({ done: 2, skipped: [] });
    const versions = [(await f.size(size.id)).priceVersion, (await f.piece(piece.id)).priceVersion];
    const again = ok(await publish(f.owner, rows));
    expect(again.done).toBe(0);
    expect(again.skipped).toHaveLength(2);
    expect(again.skipped.every((entry) => entry.message === MESSAGES.nothing_changed)).toBe(true);
    expect([(await f.size(size.id)).priceVersion, (await f.piece(piece.id)).priceVersion]).toEqual(versions);
    expect(await f.audit(size.id)).toHaveLength(2);
  });

  it("does not send a Manager's identical requests twice: the first stays waiting", async () => {
    const { size } = await calculatorSize();
    const { piece } = await ratePiece();
    await setRate(11000);
    await gstOn();
    const rows = (await review(f.manager)).map((row) => publishRow(row));
    expect(ok(await publish(f.manager, rows))).toMatchObject({ mode: 'requested', done: 2, skipped: [] });
    const pending = async () =>
      (await db.select().from(changeRequests).where(eq(changeRequests.status, 'pending'))).filter((r) => [size.id, piece.id].includes(r.targetId!));
    const first = await pending();
    expect(first).toHaveLength(2);
    const again = ok(await publish(f.manager, rows));
    expect(again.done).toBe(0);
    expect(again.skipped).toHaveLength(2);
    expect(again.skipped.every((entry) => entry.message.includes('already waiting'))).toBe(true);
    expect((await pending()).map((r) => r.id).sort()).toEqual(first.map((r) => r.id).sort());
    expect(await db.select().from(changeRequests).where(eq(changeRequests.status, 'superseded'))).toEqual([]);
  });

  it("supersedes and audits another person's waiting request for a row", async () => {
    const { size } = await calculatorSize();
    await setRate(11000);
    const asked = ok(await savePrice(f.manager, { target: sizeTarget(size.id), expectedVersion: 2, typedPricePaise: 120000 }));
    const requestId = (asked as { requestId: string }).requestId;
    const [row] = await review();
    ok(await publish(f.owner, [publishRow(row!)]));
    expect(await f.request(requestId)).toMatchObject({ status: 'superseded' });
    expect((await f.audit(requestId)).at(-1)).toMatchObject({ action: 'change_request.superseded', userId: f.owner.id });
  });

  it('starts a row with a request waiting unticked, and says so on the piece-rate rows too', async () => {
    const { size } = await calculatorSize();
    const { piece } = await ratePiece();
    await setRate(11000);
    const asked = ok(await savePrice(f.manager, { target: sizeTarget(size.id), expectedVersion: 2, typedPricePaise: 120000 }));
    expect(asked).toMatchObject({ status: 'requested' });
    ok(await savePrice(f.manager, { target: pieceTarget(piece.id), expectedVersion: 2, typedPricePaise: 90000 }));
    const [row] = await review();
    expect(row).toMatchObject({ waitingRequest: true, selected: false });
    const rate = ok(await listPieceRatePrices(f.owner)).rows.find((one) => one.target.id === piece.id);
    expect(rate).toMatchObject({ waitingRequest: true });
  });

  it('refuses a row over the largest price on its own', async () => {
    const small = await calculatorSize();
    const rate = await ratePiece();
    await setRate(11000);
    await gstOn();
    const rows = await review();
    const result = ok(
      await publish(f.owner, [
        publishRow(rowFor(rows, small.size.id)!),
        publishRow(rowFor(rows, rate.piece.id)!, { typedPricePaise: 2 ** 31 }),
      ]),
    );
    expect(result.done).toBe(1);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0]).toMatchObject({ target: { id: rate.piece.id }, message: MESSAGES.invalid_price });
    expect(await f.piece(rate.piece.id)).toMatchObject({ priceBeforeGstPaise: 80000 });
    expect(await f.size(small.size.id)).toMatchObject({ priceVersion: 3 });
  });

  it('skips a typed price that, with GST, is more than the largest price', async () => {
    const rate = await ratePiece();
    await gstOn();
    const [row] = await review();
    const result = ok(await publish(f.owner, [{ ...publishRow(row!), typedPricePaise: 2_147_483_647, expectedFinalPaise: 1 }]));
    expect(result).toMatchObject({ done: 0 });
    expect(result.skipped).toHaveLength(1);
    expect(await f.piece(rate.piece.id)).toMatchObject({ priceBeforeGstPaise: 80000 });
  });

  it('keeps a hand-set price when it is sent, or replaces it with the calculated one when it is not', async () => {
    const kept = await calculatorSize({}, 125000);
    const replaced = await calculatorSize({}, 126000);
    await gstOn();
    const rows = await review();
    expect(rows.every((row) => row.handSet && !row.selected)).toBe(true);
    const keptRow = rowFor(rows, kept.size.id)!;
    const replacedRow = rowFor(rows, replaced.size.id)!;
    const result = ok(
      await publish(f.owner, [
        { target: keptRow.target, expectedVersion: keptRow.expectedVersion, expectedFinalPaise: keptRow.kept!.ok ? keptRow.kept!.finalPaise : 0, typedPricePaise: 125000 },
        publishRow(replacedRow),
      ]),
    );
    expect(result).toMatchObject({ done: 2, skipped: [] });
    expect(await f.size(kept.size.id)).toMatchObject({ priceBeforeGstPaise: 125000, priceFinalPaise: 128800, priceHandSet: true });
    expect(await f.size(replaced.size.id)).toMatchObject({ priceBeforeGstPaise: 130000, priceFinalPaise: 133900, priceHandSet: false });
    expect(await review()).toEqual([]);
  });

  it('gives a size price to the pieces waiting for one, as saving it does', async () => {
    const { product, size } = await rateSize();
    const waiting = await f.addPiece(product.id, size.id, { state: 'waiting_price', weightCentigrams: null });
    await gstOn();
    const [row] = await review();
    expect(row).toMatchObject({ target: { id: size.id } });
    ok(await publish(f.owner, [publishRow(row!)]));
    expect(await f.piece(waiting.id)).toMatchObject({ state: 'available', priceFinalPaise: 82400 });
  });

  it('publishes a bulk typed price for piece-rate rows', async () => {
    const { piece } = await ratePiece();
    const row = ok(await listPieceRatePrices(f.owner)).rows.find((item) => item.target.id === piece.id)!;
    const result = ok(
      await publish(f.owner, [{ target: row.target, expectedVersion: row.expectedVersion, expectedFinalPaise: 90000, typedPricePaise: 90000 }]),
    );
    expect(result).toMatchObject({ done: 1 });
    expect(await f.piece(piece.id)).toMatchObject({ priceFinalPaise: 90000 });
  });

  it('refuses an empty list, more than 200 rows, duplicates and rows that are not targets', async () => {
    const { size } = await calculatorSize();
    const row: PublishRow = { target: sizeTarget(size.id), expectedVersion: 2, expectedFinalPaise: 140000 };
    expect(await publish(f.owner, [])).toMatchObject({ ok: false, reason: 'invalid_details' });
    const many = Array.from({ length: 201 }, () => ({ ...row, target: sizeTarget(crypto.randomUUID()) }));
    expect(await publish(f.owner, many)).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await publish(f.owner, [row, { ...row, target: { ...row.target, id: row.target.id.toUpperCase() } }])).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await publish(f.owner, [{ ...row, expectedVersion: 1.5 }])).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await publish(f.owner, [{ ...row, target: { type: 'other', id: size.id } } as unknown as PublishRow])).toMatchObject({ ok: false });
    expect(await publish(f.owner, 'x' as unknown as PublishRow[])).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await f.size(size.id)).toMatchObject({ priceVersion: 2 });
  });

  it('skips something unknown and keeps going', async () => {
    const { size } = await calculatorSize();
    await setRate(11000);
    const [row] = await review();
    const result = ok(
      await publish(f.owner, [{ target: sizeTarget(crypto.randomUUID()), expectedVersion: 1, expectedFinalPaise: 100 }, publishRow(row!)]),
    );
    expect(result.done).toBe(1);
    expect(result.skipped[0]).toMatchObject({ message: MESSAGES.not_found });
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 140000 });
  });
});

describe('deciding requests together', () => {
  async function request(typed: number) {
    const { size } = await calculatorSize();
    const asked = ok(await savePrice(f.manager, { target: sizeTarget(size.id), expectedVersion: 2, typedPricePaise: typed }));
    return { size, id: (asked as { requestId: string }).requestId };
  }

  it('approves the good ones and skips a stale, a decided and an unknown one with their messages', async () => {
    const a = await request(120000);
    const b = await request(121000);
    const c = await request(122000);
    const d = await request(123000);
    await db.update(catalogProductSizes).set({ weightCentigrams: 1100 }).where(eq(catalogProductSizes.id, b.size.id));
    ok(await decideRequest(f.owner, c.id, 'reject'));
    const result = ok(await decideRequests(f.owner, [a.id, b.id, c.id, crypto.randomUUID(), d.id], 'approve'));
    expect(result.done).toBe(2);
    expect(result.skipped).toHaveLength(3);
    expect(result.skipped.filter((entry) => ![b.id, c.id].includes(entry.id))).toMatchObject([{ message: MESSAGES.not_found }]);
    const stale = result.skipped.find((entry) => entry.id === b.id)!;
    expect(stale.name).toContain('Kada');
    expect(stale.message).toContain('changed');
    expect(result.skipped.find((entry) => entry.id === c.id)).toMatchObject({ message: MESSAGES.already_decided });
    expect(await f.size(a.size.id)).toMatchObject({ priceBeforeGstPaise: 120000 });
    expect(await f.size(d.size.id)).toMatchObject({ priceBeforeGstPaise: 123000 });
    expect(await f.size(b.size.id)).toMatchObject({ priceVersion: 2 });
    expect(await f.request(a.id)).toMatchObject({ status: 'approved', decidedBy: f.owner.id });
    expect((await f.audit(a.id)).at(-1)).toMatchObject({ action: 'change_request.approved' });
  });

  it('rejects them together, with a note', async () => {
    const a = await request(120000);
    const b = await request(121000);
    const result = ok(await decideRequests(f.owner, [a.id, b.id], 'reject', 'Too low'));
    expect(result).toMatchObject({ done: 2, skipped: [] });
    expect(await f.request(b.id)).toMatchObject({ status: 'rejected', note: 'Too low' });
    expect(await f.size(a.size.id)).toMatchObject({ priceVersion: 2 });
  });

  it('is for the Owner, and refuses nothing, more than 200 or a bad decision', async () => {
    const a = await request(120000);
    expect(await decideRequests(f.manager, [a.id], 'approve')).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await decideRequests(f.owner, [], 'approve')).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await decideRequests(f.owner, Array.from({ length: 201 }, () => crypto.randomUUID()), 'approve')).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await decideRequests(f.owner, [a.id], 'maybe' as never)).toMatchObject({ ok: false, reason: 'invalid_decision' });
    expect(await decideRequests(f.owner, [a.id], 'approve', 'x'.repeat(501))).toMatchObject({ ok: false, reason: 'invalid_note' });
    expect(await f.request(a.id)).toMatchObject({ status: 'pending' });
  });

  it('decides other kinds of request too', async () => {
    const name = `Batch ${f.next()}`;
    const asked = ok(await saveCategory(f.manager, { name, ratePaisePerGram: 9000, purity: '92.5', purityVerified: false, finish: 'plain', lines: [designLine], active: true }));
    const requestId = (asked as { requestId: string }).requestId;
    const result = ok(await decideRequests(f.owner, [requestId], 'reject'));
    expect(result).toMatchObject({ done: 1, skipped: [] });
    await db.delete(changeRequests).where(eq(changeRequests.id, requestId));
  });
});
