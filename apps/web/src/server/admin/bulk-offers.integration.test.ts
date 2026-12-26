// Offers on many products at once, the list of all offers and the ids behind "select all".
// Runs against the throwaway Postgres (pnpm test:integration).
import { randomUUID } from 'node:crypto';
import { catalogOffers, changeRequests } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogFixtures, db, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import { getProductBySlug } from '../../lib/catalog';
import { listAllOffers, matchingProductIds, previewOffers, saveOffers } from './bulk-offers';
import { saveOffer } from './offers';
import type { PricingDeps } from './pricing-shared';
import type { ListQuery } from './product-list';

const f = catalogFixtures('bulk-offers');
beforeAll(() => f.setUp());
beforeEach(() => f.emptyCatalog());
afterAll(() => f.tearDown());

// 15 December 2026, India time.
const deps: PricingDeps = { db, now: () => new Date('2026-12-15T06:00:00Z') };
const percent = (percentBasisPoints: number, startsOn: string | null = null, endsOn: string | null = null) => ({
  percentBasisPoints,
  startsOn,
  endsOn,
});

/** A piece-rate product tracked by count, its one size at Rs 800 before GST (Rs 824 with GST), 2 in stock. */
const priced = (over: Parameters<typeof f.draft>[0] = {}) => f.withSize(f.draft({ tracking: 'count', ...over }), { ...priceColumns, quantity: 2 });
const offerRows = (productId: string) => db.select().from(catalogOffers).where(eq(catalogOffers.productId, productId));
const requests = () => db.select().from(changeRequests).where(eq(changeRequests.targetType, 'product_offer'));
const preview = async (productIds: string[], percentBasisPoints = 1000, viewer = f.owner) =>
  ok(await previewOffers(viewer, { productIds, percentBasisPoints }, deps)).rows;
const save = (viewer: typeof f.owner, items: { productId: string; expectedVersion: number }[], offer: ReturnType<typeof percent> | null, token: string = randomUUID()) =>
  saveOffers(viewer, { token, items, offer }, deps);
const items = (...ids: string[]) => ids.map((productId) => ({ productId, expectedVersion: 0 }));

describe('previewOffers', () => {
  it('gives the normal and the offer price the shop would charge', async () => {
    const { product } = await priced();
    // 10% off Rs 800 is Rs 720, plus 3% GST is Rs 741.60, so Rs 742.
    expect(await preview([product.id])).toEqual([
      {
        productId: product.id,
        name: product.name,
        code: product.code,
        expectedVersion: 0,
        fromPaise: 82400,
        offerFromPaise: 74200,
        replaces: false,
        ownOffers: 0,
        refusal: null,
      },
    ]);
  });

  it('rounds before GST as the shop does, and the shop shows the same numbers after saving', async () => {
    const rounded = {
      priceBeforeGstPaise: 83000,
      priceFinalPaise: 85500,
      priceInput: { ...priceColumns.priceInput, typedPricePaise: 83000, rounding: { stepPaise: 1000 as const, mode: 'up' as const } },
    };
    const { product } = await f.withSize(f.draft({ tracking: 'count' }), { ...rounded, priceHandSet: false, quantity: 1 });
    // 10% off 830 is 747, up to 750; GST makes 772.50, so 773.
    const [row] = await preview([product.id]);
    expect(row).toMatchObject({ fromPaise: 85500, offerFromPaise: 77300 });
    ok(await save(f.owner, items(product.id), percent(1000)));
    await f.setState(product.id, 'published');
    expect((await getProductBySlug(product.code.toLowerCase()))!.price).toMatchObject({ paise: 77300, wasPaise: 85500 });
  });

  it('says an existing offer is replaced, with its version', async () => {
    const { product } = await priced();
    ok(await saveOffer(f.owner, { target: { type: 'product', id: product.id }, expectedVersion: 0, offer: percent(2000) }, deps));
    expect(await preview([product.id])).toMatchObject([{ expectedVersion: 1, replaces: true, fromPaise: 82400, offerFromPaise: 74200 }]);
  });

  it('ownOffers counts sizes that keep their own price', async () => {
    const { product, size } = await priced();
    const second = await f.addSize(product.id, { sizeValueId: f.size12, ...priceColumns, quantity: 1 });
    const third = await f.addSize(product.id, { sizeValueId: f.size14, ...priceColumns, quantity: 1 });
    await db.insert(catalogOffers).values([
      { sizeId: size.id, priceBeforeGstPaise: 50000 },
      // Ended and removed offers do not keep a size from the product's offer.
      { sizeId: second.id, priceBeforeGstPaise: 50000, endsOn: '2026-12-14' },
      { sizeId: third.id },
    ]);
    // The size with its own offer is the cheapest: Rs 515, not the 10%.
    expect(await preview([product.id])).toMatchObject([{ ownOffers: 1, fromPaise: 82400, offerFromPaise: 51500 }]);
  });

  it('keeps the normal price of a size whose own offer is the dearer one', async () => {
    const { product, size } = await priced();
    await db.insert(catalogOffers).values({ sizeId: size.id, priceBeforeGstPaise: 78000 });
    // The shop charges the size its own Rs 803, not 10% off.
    expect(await preview([product.id])).toMatchObject([{ ownOffers: 1, offerFromPaise: 80300 }]);
  });

  it('names why a product cannot take the offer', async () => {
    const { product: none } = await f.withSize(f.draft({ tracking: 'count' }));
    const { product: archived } = await priced();
    await f.setState(archived.id, 'archived');
    const rows = await preview([none.id, archived.id, NOWHERE]);
    expect(rows.map((row) => row.productId)).toEqual([none.id, archived.id, NOWHERE]);
    expect(rows[0]).toMatchObject({ fromPaise: null, offerFromPaise: null, refusal: expect.stringContaining('no saved price') as string });
    expect(rows[1]).toMatchObject({ offerFromPaise: null, refusal: expect.any(String) as string });
    expect(rows[2]).toMatchObject({ name: 'An item that no longer exists', refusal: expect.any(String) as string });
  });

  it('is for those who may set prices, with a sound percentage and at most 200 products', async () => {
    const { product } = await priced();
    const ask = (viewer: typeof f.owner, productIds: string[], percentBasisPoints = 1000) =>
      previewOffers(viewer, { productIds, percentBasisPoints }, deps);
    expect(await ask(f.editor, [product.id])).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await ask(f.manager, [product.id])).toMatchObject({ ok: true });
    expect(await ask(f.owner, [product.id], 10000)).toMatchObject({ ok: false, reason: 'invalid_offer_value' });
    expect(await ask(f.owner, [])).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await ask(f.owner, [product.id, product.id])).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await ask(f.owner, Array.from({ length: 201 }, () => randomUUID()))).toMatchObject({ ok: false, reason: 'invalid_details' });
  });
});

describe('saveOffers', () => {
  it("an Owner's offer starts on every product", async () => {
    const one = await priced();
    const two = await priced();
    expect(ok(await save(f.owner, items(one.product.id, two.product.id), percent(1000, null, '2026-12-31')))).toEqual({
      ok: true,
      mode: 'applied',
      done: 2,
      skipped: [],
    });
    for (const { product } of [one, two]) {
      expect(await offerRows(product.id)).toMatchObject([{ percentBasisPoints: 1000, endsOn: '2026-12-31', version: 1 }]);
    }
  });

  it("a Manager's becomes one request each and changes nothing", async () => {
    const one = await priced();
    const two = await priced();
    expect(ok(await save(f.manager, items(one.product.id, two.product.id), percent(1000)))).toMatchObject({ mode: 'requested', done: 2 });
    expect(await offerRows(one.product.id)).toEqual([]);
    expect((await requests()).map((one) => [one.targetId, one.status]).sort()).toEqual(
      [one.product.id, two.product.id].map((id) => [id, 'pending']).sort(),
    );
  });

  it('end before start is refused', async () => {
    const { product } = await priced();
    expect(await save(f.owner, items(product.id), percent(1000, '2026-12-20', '2026-12-19'))).toEqual({
      ok: false,
      reason: 'offer_dates_order',
      message: 'Ends before it starts.',
    });
    expect(await offerRows(product.id)).toEqual([]);
  });

  it('a product with no price is skipped and named', async () => {
    const good = await priced();
    const { product: bare } = await f.withSize(f.draft({ name: 'Bare', tracking: 'count' }));
    expect(ok(await save(f.owner, items(bare.id, good.product.id, NOWHERE), percent(1000)))).toMatchObject({
      done: 1,
      skipped: [
        { productId: bare.id, name: 'Bare', message: expect.stringContaining('no saved price') as string },
        { productId: NOWHERE, name: 'An item that no longer exists' },
      ],
    });
    expect(await offerRows(good.product.id)).toHaveLength(1);
  });

  it('a stale offer version is skipped', async () => {
    const one = await priced();
    const two = await priced();
    ok(await save(f.owner, items(one.product.id), percent(2000)));
    expect(ok(await save(f.owner, items(one.product.id, two.product.id), percent(1000)))).toMatchObject({
      done: 1,
      skipped: [{ productId: one.product.id }],
    });
    expect(await offerRows(one.product.id)).toMatchObject([{ percentBasisPoints: 2000, version: 1 }]);
  });

  it('null ends offers', async () => {
    const one = await priced();
    const two = await priced();
    ok(await save(f.owner, items(one.product.id), percent(2000)));
    const ended = ok(await save(f.owner, [{ productId: one.product.id, expectedVersion: 1 }, ...items(two.product.id)], null));
    expect(ended).toMatchObject({ done: 1, skipped: [{ productId: two.product.id }] });
    expect(await offerRows(one.product.id)).toMatchObject([{ percentBasisPoints: null, version: 2 }]);
  });

  it("asks to end an offer for a Manager, and leaves it running", async () => {
    const { product } = await priced();
    ok(await save(f.owner, items(product.id), percent(2000)));
    expect(ok(await save(f.manager, [{ productId: product.id, expectedVersion: 1 }], null))).toMatchObject({ mode: 'requested', done: 1 });
    expect(await offerRows(product.id)).toMatchObject([{ percentBasisPoints: 2000, version: 1 }]);
  });

  it('the same token twice saves once', async () => {
    const { product } = await priced();
    const token = randomUUID();
    const first = ok(await save(f.manager, items(product.id), percent(1000), token));
    expect(ok(await save(f.manager, items(product.id), percent(1000), token))).toEqual(first);
    expect(await requests()).toHaveLength(1);
  });

  it('refuses another role, more than 200, the same product twice and a bad token', async () => {
    const { product } = await priced();
    expect(await save(f.editor, items(product.id), percent(1000))).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await save(f.owner, [], percent(1000))).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await save(f.owner, items(product.id, product.id), percent(1000))).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await save(f.owner, items(...Array.from({ length: 201 }, () => randomUUID())), percent(1000))).toMatchObject({
      ok: false,
      reason: 'invalid_details',
    });
    expect(await save(f.owner, items(product.id), percent(10000))).toMatchObject({ ok: false, reason: 'invalid_offer_value' });
    expect(await save(f.owner, items(product.id), percent(1000), 'again')).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await offerRows(product.id)).toEqual([]);
  });
});

describe('listAllOffers', () => {
  const all = async () => ok(await listAllOffers(f.owner, deps)).rows;

  it('lists product, size and piece offers with their state and waiting requests', async () => {
    const { product, size } = await priced({ name: 'Anklet' });
    const sized = await f.addSize(product.id, { sizeValueId: f.size12, ...priceColumns });
    const { product: kada, size: kadaSize } = await f.withSize(f.draft({ name: 'Kada' }), priceColumns);
    const piece = await f.addPiece(kada.id, kadaSize.id, priceColumns);
    await db.insert(catalogOffers).values([
      { productId: product.id, percentBasisPoints: 1000 },
      { sizeId: sized.id, priceBeforeGstPaise: 50000, startsOn: '2026-12-25' },
      { sizeId: size.id, version: 2 },
      { pieceId: piece.id, priceBeforeGstPaise: 50000, endsOn: '2026-12-14' },
    ]);
    ok(await save(f.manager, [{ productId: product.id, expectedVersion: 1 }], null));
    expect(await all()).toEqual([
      expect.objectContaining({
        target: { type: 'product', id: product.id },
        productId: product.id,
        code: product.code,
        name: 'Anklet',
        label: 'Whole product',
        offer: { percentBasisPoints: 1000, startsOn: null, endsOn: null },
        state: 'running',
        version: 1,
        waiting: true,
      }),
      expect.objectContaining({ target: { type: 'size', id: sized.id }, label: 'Size 12', state: 'upcoming', waiting: false }),
      expect.objectContaining({ target: { type: 'piece', id: piece.id }, label: `Piece ${piece.code}`, state: 'ended' }),
    ]);
    expect(await listAllOffers(f.editor, deps)).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('ended offers leave the list after 30 days', async () => {
    const one = await priced();
    const two = await priced();
    await db.insert(catalogOffers).values([
      { productId: one.product.id, percentBasisPoints: 1000, endsOn: '2026-11-15' },
      { productId: two.product.id, percentBasisPoints: 1000, endsOn: '2026-11-14' },
    ]);
    expect((await all()).map((row) => row.productId)).toEqual([one.product.id]);
  });

  it('leaves out archived products and pieces no longer for sale', async () => {
    const { product } = await priced();
    const { product: kada, size } = await f.withSize(f.draft(), priceColumns);
    const piece = await f.addPiece(kada.id, size.id, { ...priceColumns, state: 'sold' });
    await db.insert(catalogOffers).values([
      { productId: product.id, percentBasisPoints: 1000 },
      { pieceId: piece.id, priceBeforeGstPaise: 50000 },
    ]);
    await f.setState(product.id, 'archived');
    expect(await all()).toEqual([]);
  });
});

describe('matchingProductIds', () => {
  const query = (over: Partial<ListQuery> = {}): ListQuery => ({ chip: 'all', sort: 'name', categoryIds: [], silver: [], noPhoto: false, ...over });
  const ids = async (over: Partial<ListQuery> = {}) => {
    const { ids, total } = ok(await matchingProductIds(f.owner, query(over), deps));
    return { ids, total };
  };

  it('follows the chip and search, and says the total', async () => {
    const { product: bangle } = await priced({ name: 'Bangle' });
    const { product: anklet } = await priced({ name: 'Anklet' });
    const { product: old } = await priced({ name: 'Anklet old' });
    await f.setState(old.id, 'archived');
    await db.insert(catalogOffers).values({ productId: bangle.id, percentBasisPoints: 1000 });
    expect(await ids()).toEqual({ ids: [anklet.id, bangle.id], total: 2 });
    expect(await ids({ q: 'ankl' })).toEqual({ ids: [anklet.id], total: 1 });
    expect(await ids({ chip: 'on_offer' })).toEqual({ ids: [bangle.id], total: 1 });
    expect(await ids({ chip: 'archived' })).toEqual({ ids: [old.id], total: 1 });
    expect(await matchingProductIds(f.editor, query(), deps)).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await matchingProductIds(f.owner, query({ chip: 'sold' as never }), deps)).toMatchObject({ ok: false, reason: 'invalid_details' });
  });

  it('gives at most 200 ids and the whole total', async () => {
    for (let index = 0; index < 201; index += 1) await f.withSize(f.draft({ tracking: 'count' }));
    const { ids: found, total } = await ids();
    expect([found.length, total]).toEqual([200, 201]);
  }, 60_000);
});
