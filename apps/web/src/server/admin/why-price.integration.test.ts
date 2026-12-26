// The sums and the shop tile behind one price. Runs against the throwaway Postgres.
import { auditLogs, catalogOffers, changeRequests, pricingSettings, silverCategories, silverRateHistory, users } from '@argiva/db';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, designLine, ok, priceColumns } from '../../../test/catalog-fixtures';
import { decideRequest } from './change-requests';
import { addPieces } from './pieces';
import { listPriceReview, publishPrices } from './price-review';
import { savePrice, type PriceTarget } from './prices';
import { saveRates } from './rate-change';
import { whyPrice } from './why-price';

const f = catalogFixtures('why-price');
beforeAll(() => f.setUp());
afterEach(async () => {
  await f.emptyCatalog();
  await db.delete(pricingSettings);
  await db.delete(silverRateHistory).where(eq(silverRateHistory.categoryId, f.silverId));
  await db.update(silverCategories).set({ ratePaisePerGram: 10000, lines: [designLine], version: 1 }).where(eq(silverCategories.id, f.silverId));
});
afterAll(() => f.tearDown());

const sizeTarget = (id: string): PriceTarget => ({ type: 'size', id });
/** Rounding up to Rs 10, GST 3% if asked. */
const settings = (gstEnabled: boolean) =>
  db.insert(pricingSettings).values({ id: 1, roundingStepPaise: 1000, roundingMode: 'up', gstEnabled, gstRateBasisPoints: 300 });
/** Rs 100 a gram and a Rs 300 charge. */
async function calculatorSize(weightCentigrams: number | null = 1000) {
  return f.withSize(f.calculator({ tracking: 'count' }), { weightCentigrams, quantity: 2 });
}
const save = async (target: PriceTarget, typedPricePaise?: number) =>
  ok(await savePrice(f.owner, { target, expectedVersion: 1, typedPricePaise }));
/** The rate goes up by proposal, so the saved price is out of date and listed. */
const atRate = (ratePaisePerGram: number) => [{ silverCategoryId: f.silverId, expectedVersion: 1, ratePaisePerGram }];
const rowOf = async (id: string, proposed: ReturnType<typeof atRate>) =>
  ok(await listPriceReview(f.owner, { proposed })).rows.find((row) => row.target.id === id)!;
const final = (result: { ok: boolean; finalPaise?: number }) => (result.ok ? result.finalPaise : undefined);

describe('why this price', () => {
  it('the sums end at the review price for a worked-out size', async () => {
    const { size } = await calculatorSize();
    await save(sizeTarget(size.id));
    const proposed = atRate(11000);
    const row = await rowOf(size.id, proposed);
    const { why } = ok(await whyPrice(f.manager, { target: sizeTarget(size.id), proposed }));

    expect(why.lines).toEqual([
      { label: 'Silver', detail: '10 g × ₹110 a gram', paise: 110000 },
      { label: 'Design charge', detail: 'Fixed charge of ₹300', paise: 30000 },
    ]);
    expect(why).toMatchObject({ totalPaise: 140000, roundedPaise: 140000, gstPaise: null, problem: null, typed: null, offer: null });
    expect(why.finalPaise).toBe(final(row.calculated));
    expect(why.was).toEqual({ finalPaise: 130000, ratePaisePerGram: 10000 });
    expect(why.tile!.price).toEqual({ paise: 140000, wasPaise: null, from: false });
  });

  it('the sums end at the review price for a typed one, kept', async () => {
    const { size } = await calculatorSize();
    await save(sizeTarget(size.id), 150000);
    const proposed = atRate(11000);
    const row = await rowOf(size.id, proposed);
    const kept = ok(await whyPrice(f.owner, { target: sizeTarget(size.id), typedPricePaise: row.now.beforeGstPaise, proposed })).why;

    expect(kept.finalPaise).toBe(final(row.kept!));
    expect(kept.roundedPaise).toBe(150000);
    expect(kept.typed).toEqual({ paise: 150000, at: expect.any(Date) as Date, by: 'why-price owner' });
    const worked = ok(await whyPrice(f.owner, { target: sizeTarget(size.id), proposed })).why;
    expect(worked.finalPaise).toBe(final(row.calculated));
  });

  it('the sums end at the review price for a piece', async () => {
    const { product, size } = await f.withSize(f.draft(), {});
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    const target: PriceTarget = { type: 'piece', id: piece.id };
    await save(target, 48000);
    // GST switched on since: the price is listed again.
    await settings(true);
    const row = ok(await listPriceReview(f.owner)).rows.find((one) => one.target.id === piece.id)!;
    const { why } = ok(await whyPrice(f.owner, { target }));

    expect(why).toMatchObject({ lines: [], totalPaise: 48000, roundedPaise: 48000, gstPaise: 1440, problem: null });
    expect(why.finalPaise).toBe(final(row.calculated));
    expect(why.typed).toMatchObject({ paise: 48000 });
    expect(why.was).toEqual({ finalPaise: 48000, ratePaisePerGram: null });
    expect(why.tile!.price!.paise).toBe(why.finalPaise);
  });

  it('with GST on, rounding comes before GST', async () => {
    await settings(true);
    const { size } = await calculatorSize(523);
    const { why } = ok(await whyPrice(f.owner, { target: sizeTarget(size.id) }));
    expect(why).toMatchObject({ totalPaise: 82300, roundedPaise: 83000, gstPaise: 2490, finalPaise: 85500, was: null, typed: null });
  });

  it('the offer price equals offerPrice, and the tile shows it', async () => {
    await settings(true);
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }), { quantity: 1 });
    await db.insert(catalogOffers).values({ productId: product.id, percentBasisPoints: 1000, updatedBy: f.owner.id });
    const { why } = ok(await whyPrice(f.owner, { target: sizeTarget(size.id), typedPricePaise: 48000 }));

    expect(why.offer).toEqual({ finalPaise: 45300, percentBasisPoints: 1000, startsOn: null, running: true });
    expect(why.tile!.price).toEqual({ paise: 45300, wasPaise: 49400, from: false });
  });

  it('a missing weight gives a problem and no tile', async () => {
    const { size } = await calculatorSize(null);
    const { why } = ok(await whyPrice(f.owner, { target: sizeTarget(size.id) }));
    expect(why).toEqual({
      lines: [],
      totalPaise: 0,
      roundedPaise: 0,
      gstPaise: null,
      finalPaise: null,
      problem: 'Add the weight to get a price.',
      was: null,
      typed: null,
      offer: null,
      tile: null,
    });
  });

  it('an offer not yet started is marked and the tile keeps the full price', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }), { quantity: 1, ...priceColumns });
    await db.insert(catalogOffers).values({ productId: product.id, percentBasisPoints: 1000, startsOn: '2099-12-25', updatedBy: f.owner.id });
    const { why } = ok(await whyPrice(f.owner, { target: sizeTarget(size.id) }));

    expect(why.offer).toMatchObject({ startsOn: '2099-12-25', running: false });
    expect(why.offer!.finalPaise).toBeLessThan(why.finalPaise!);
    expect(why.tile!.price).toEqual({ paise: why.finalPaise, wasPaise: null, from: false });
  });

  it('the tile gives a size price to its waiting pieces, as saving would', async () => {
    const { product, size } = await f.withSize(f.draft(), {});
    await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    const { why } = ok(await whyPrice(f.owner, { target: sizeTarget(size.id), typedPricePaise: 48000 }));
    expect(why.tile!.price).toEqual({ paise: 48000, wasPaise: null, from: false });
    expect(why.tile!.options).toHaveLength(1);
    expect(why.tile!.options[0]).toMatchObject({ pricePaise: 48000, maxQuantity: 1 });
  });

  it('a Catalog Editor is refused', async () => {
    const { size } = await calculatorSize();
    expect(await whyPrice(f.editor, { target: sizeTarget(size.id) })).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  const why = async (target: PriceTarget, more: Partial<Parameters<typeof whyPrice>[1]> = {}) =>
    ok(await whyPrice(f.owner, { target, ...more })).why;
  /** The Owner saves a price again, at the version the size is at now. */
  const saveAgain = async (id: string, typedPricePaise: number | undefined, owner = f.owner) =>
    ok(await savePrice(owner, { target: sizeTarget(id), expectedVersion: (await f.size(id)).priceVersion, typedPricePaise }));

  it('typed by a Manager and approved by the Owner: the Manager is named', async () => {
    const { size } = await calculatorSize();
    const asked = ok(await savePrice(f.manager, { target: sizeTarget(size.id), expectedVersion: 1, typedPricePaise: 150000 }));
    if (asked.status !== 'requested') throw new Error(asked.status);
    ok(await decideRequest(f.owner, asked.requestId, 'approve'));
    const [request] = await db.select().from(changeRequests).where(eq(changeRequests.id, asked.requestId));

    expect((await why(sizeTarget(size.id))).typed).toEqual({ paise: 150000, at: request!.createdAt, by: 'why-price manager' });
  });

  it('a republish after GST is switched on keeps the person who typed the price', async () => {
    const { size } = await calculatorSize();
    await save(sizeTarget(size.id), 150000);
    const first = (await why(sizeTarget(size.id))).typed!;
    await settings(true);
    const other = await f.addPerson('owner');
    await saveAgain(size.id, 150000, other);

    expect((await why(sizeTarget(size.id))).typed).toEqual(first);
  });

  it('a price typed again after another one names who typed it last', async () => {
    const { size } = await calculatorSize();
    await save(sizeTarget(size.id), 150000);
    await saveAgain(size.id, 160000);
    const other = await f.addPerson('owner');
    await db.update(users).set({ name: 'why-price second' }).where(eq(users.id, other.id));
    await saveAgain(size.id, 150000, other);

    expect((await why(sizeTarget(size.id))).typed).toMatchObject({ paise: 150000, by: 'why-price second' });
  });

  it('a piece priced from its size names who typed the size price', async () => {
    const { product, size } = await f.withSize(f.draft(), {});
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    await save(sizeTarget(size.id), 48000);
    const [entry] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, size.id), eq(auditLogs.action, 'price.saved')));

    expect((await why({ type: 'piece', id: piece.id })).typed).toEqual({ paise: 48000, at: entry!.createdAt, by: 'why-price owner' });
  });

  it('a typed price with no record names nobody', async () => {
    const { size } = await f.withSize(f.draft({ tracking: 'count' }), { quantity: 1, ...priceColumns, pricedBy: f.owner.id, pricedAt: new Date() });
    expect((await why(sizeTarget(size.id))).typed).toEqual({ paise: 80000, at: null, by: null });
  });

  /** Two calculator sizes, GST on, saved at today's rate: the lighter one carries the "From" price. */
  async function twoSizes(lightTyped?: number) {
    await settings(true);
    const { product, size: heavy } = await calculatorSize(2000);
    const light = await f.addSize(product.id, { sizeValueId: f.size12, weightCentigrams: 500, quantity: 1 });
    await save(sizeTarget(heavy.id));
    await save(sizeTarget(light.id), lightTyped);
    return { heavy, light };
  }
  /** The Owner saves the rate and publishes what the review ticks. */
  async function publishAt(proposed: ReturnType<typeof atRate>) {
    ok(await saveRates(f.owner, { token: crypto.randomUUID(), rates: proposed }));
    const rows = ok(await listPriceReview(f.owner))
      .rows.filter((row) => row.selected)
      .map((row) => ({ target: row.target, expectedVersion: row.expectedVersion, expectedFinalPaise: final(row.calculated)! }));
    ok(await publishPrices(f.owner, { token: crypto.randomUUID(), rows }));
  }

  it('with a proposed rate the tile is what the shop shows once both sizes are published', async () => {
    const { heavy } = await twoSizes();
    const proposed = atRate(12000);
    const before = (await why(sizeTarget(heavy.id), { proposed })).tile!;
    await publishAt(proposed);
    const after = (await why(sizeTarget(heavy.id))).tile!;

    expect({ price: before.price, options: before.options }).toEqual({ price: after.price, options: after.options });
  });

  it('with a proposed rate a price typed by hand stays as it is in the tile', async () => {
    const { heavy, light } = await twoSizes(70000);
    const tile = (await why(sizeTarget(heavy.id), { proposed: atRate(12000) })).tile!;
    expect(tile.price!.paise).toBe((await f.size(light.id)).priceFinalPaise);
  });

  it('with a proposed rate the other pieces are priced at it too', async () => {
    const { product, size } = await f.withSize(f.calculator(), {});
    const [heavy, light] = [
      await f.addPiece(product.id, size.id, { weightCentigrams: 2000 }),
      await f.addPiece(product.id, size.id, { weightCentigrams: 500 }),
    ];
    for (const piece of [heavy, light]) await save({ type: 'piece', id: piece.id });
    const target: PriceTarget = { type: 'piece', id: heavy.id };
    const proposed = atRate(12000);
    const before = (await why(target, { proposed })).tile!;
    await publishAt(proposed);

    expect(before.price).toEqual((await why(target)).tile!.price);
  });

  it('an unchanged size price gives nothing to its waiting pieces', async () => {
    const { product, size } = await f.withSize(f.draft(), {});
    await save(sizeTarget(size.id), 48000);
    await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    const { tile } = await why(sizeTarget(size.id));
    expect(tile!.options).toEqual([expect.objectContaining({ maxQuantity: 0 })]);
  });

  it('an ignored running offer still tells of a later lower one', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }), { quantity: 1, ...priceColumns });
    await db.insert(catalogOffers).values({ sizeId: size.id, priceBeforeGstPaise: 999999, endsOn: '2099-12-01', updatedBy: f.owner.id });
    await db.insert(catalogOffers).values({ productId: product.id, percentBasisPoints: 1000, startsOn: '2099-12-25', updatedBy: f.owner.id });

    expect((await why(sizeTarget(size.id))).offer).toMatchObject({ percentBasisPoints: 1000, startsOn: '2099-12-25', running: false });
  });

  it('a piece that copied its size price names nobody after a republish', async () => {
    const product = await f.make(f.draft());
    const size = await f.addSize(product.id);
    await save(sizeTarget(size.id), 48000);
    ok(await addPieces(f.owner, { productId: product.id, expectedVersion: (await f.product(product.id)).version, sizeId: size.id, count: 1 }));
    const [piece] = await f.pieces(product.id);
    await settings(true);
    const other = await f.addPerson('owner');
    const target: PriceTarget = { type: 'piece', id: piece!.id };
    ok(await savePrice(other, { target, expectedVersion: piece!.priceVersion, typedPricePaise: 48000 }));

    expect((await why(target)).typed).toEqual({ paise: 48000, at: null, by: null });
  });

  it('with a proposed rate a price with a waiting request stays as it is in the tile', async () => {
    const { heavy, light } = await twoSizes();
    const asked = ok(await savePrice(f.manager, { target: sizeTarget(light.id), expectedVersion: 2, typedPricePaise: 70000 }));
    expect(asked.status).toBe('requested');
    const tile = (await why(sizeTarget(heavy.id), { proposed: atRate(12000) })).tile!;
    expect(tile.price!.paise).toBe((await f.size(light.id)).priceFinalPaise);
  });
});
