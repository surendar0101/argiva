// The sums and the shop tile behind one price. Runs against the throwaway Postgres.
import { catalogOffers, pricingSettings } from '@argiva/db';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, ok, priceColumns } from '../../../test/catalog-fixtures';
import { listPriceReview } from './price-review';
import { savePrice, type PriceTarget } from './prices';
import { whyPrice } from './why-price';

const f = catalogFixtures('why-price');
beforeAll(() => f.setUp());
afterEach(async () => {
  await f.emptyCatalog();
  await db.delete(pricingSettings);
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
});
