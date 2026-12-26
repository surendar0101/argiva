// Offers on many products at once, the list of all offers and the ids behind "select all".
// Runs against the throwaway Postgres (pnpm test:integration).
import { randomUUID } from 'node:crypto';
import { catalogOffers, catalogProducts, changeRequests } from '@argiva/db';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogFixtures, db, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import { getProductBySlug } from '../../lib/catalog';
import { listAllOffers, matchingProductIds, previewOffers, saveOffers, type SaveOffersInput } from './bulk-offers';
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
const save = (viewer: typeof f.owner, items: SaveOffersInput['items'], offer: ReturnType<typeof percent> | null, token: string = randomUUID()) =>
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
        current: null,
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
    expect(await preview([product.id])).toMatchObject([{ expectedVersion: 1, replaces: true, current: 'running', fromPaise: 82400, offerFromPaise: 74200 }]);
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

  it('works a scheduled offer out on its first day', async () => {
    const { product, size } = await priced();
    const second = await f.addSize(product.id, { sizeValueId: f.size12, ...priceColumns, quantity: 1 });
    await db.insert(catalogOffers).values([
      // Cheaper than 10% off today, but over before the new offer starts.
      { sizeId: size.id, priceBeforeGstPaise: 50000, endsOn: '2026-12-19' },
      // Not running today, begun by then.
      { sizeId: second.id, priceBeforeGstPaise: 60000, startsOn: '2026-12-18' },
    ]);
    const ask = async (startsOn?: string) =>
      ok(await previewOffers(f.owner, { productIds: [product.id], percentBasisPoints: 1000, startsOn }, deps)).rows;
    expect(await ask()).toMatchObject([{ ownOffers: 1, offerFromPaise: 51500 }]);
    expect(await ask('2026-12-20')).toMatchObject([{ ownOffers: 1, offerFromPaise: 61800 }]);
    // A start already past is today.
    expect(await ask('2026-12-01')).toMatchObject([{ ownOffers: 1, offerFromPaise: 51500 }]);
  });

  it('checks the dates as a save would', async () => {
    const { product } = await priced();
    const ask = (startsOn: string | null, endsOn: string | null) =>
      previewOffers(f.owner, { productIds: [product.id], percentBasisPoints: 1000, startsOn, endsOn }, deps);
    expect(await ask('2026-12-20', '2026-12-19')).toEqual({ ok: false, reason: 'offer_dates_order', message: 'Ends before it starts.' });
    expect(await ask(null, '2026-12-14')).toMatchObject({ ok: false, reason: 'offer_ended' });
    expect(await ask('soon', null)).toMatchObject({ ok: false, reason: 'invalid_offer_dates' });
  });

  it('says nothing would change for the offer already in use', async () => {
    const { product } = await priced();
    ok(await save(f.owner, items(product.id), percent(1000, null, '2026-12-31')));
    const ask = async (endsOn: string) =>
      ok(await previewOffers(f.owner, { productIds: [product.id], percentBasisPoints: 1000, endsOn }, deps)).rows;
    expect(await ask('2026-12-31')).toMatchObject([{ offerFromPaise: null, refusal: expect.stringContaining('Nothing has changed') as string }]);
    expect(await ask('2026-12-30')).toMatchObject([{ offerFromPaise: 74200, refusal: null }]);
  });

  it('breaks a tie between sizes as the shop does', async () => {
    const dearer = {
      priceBeforeGstPaise: 90000,
      priceFinalPaise: 92700,
      priceHandSet: false,
      priceInput: { ...priceColumns.priceInput, typedPricePaise: 90000 },
    };
    // Added in the opposite order to the sizes' own.
    const { product } = await f.withSize(f.draft({ tracking: 'count' }), { sizeValueId: f.size14, ...priceColumns, quantity: 1 });
    const first = await f.addSize(product.id, { sizeValueId: f.size12, ...dearer, quantity: 1 });
    await db.insert(catalogOffers).values({ sizeId: first.id, priceBeforeGstPaise: 72000 });
    const [row] = await preview([product.id]);
    ok(await save(f.owner, items(product.id), percent(1000)));
    await f.setState(product.id, 'published');
    const shop = (await getProductBySlug(product.code.toLowerCase()))!.price!;
    expect(shop).toMatchObject({ paise: 74200, wasPaise: 92700 });
    expect(row).toMatchObject({ offerFromPaise: shop.paise, fromPaise: shop.wasPaise });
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

describe("previewOffers' shop tile", () => {
  const tileOf = async (productIds: string[], startsOn: string | null = null) =>
    ok(await previewOffers(f.owner, { productIds, percentBasisPoints: 1000, startsOn }, deps));

  it('is of the first product, at the offer price with GST, with no other tile', async () => {
    const [first, second] = [await priced(), await priced()];
    const { rows, tile } = await tileOf([first.product.id, second.product.id]);
    expect(rows[0]).toMatchObject({ fromPaise: 82400, offerFromPaise: 74200 });
    expect(tile).toMatchObject({ id: first.product.id, price: { paise: rows[0]!.offerFromPaise, wasPaise: rows[0]!.fromPaise } });
  });

  it("is worked out on the offer's first day", async () => {
    const { product } = await priced();
    const { rows, tile } = await tileOf([product.id], '2026-12-25');
    expect(tile?.price?.paise).toBe(rows[0]!.offerFromPaise);
  });

  it('is null with no price or a refusal', async () => {
    const { product } = await f.withSize(f.draft({ tracking: 'count' }), { quantity: 1 });
    expect((await tileOf([product.id])).tile).toBeNull();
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
      withdrawn: 0,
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
        { target: { type: 'product', id: bare.id }, name: 'Bare', message: expect.stringContaining('no saved price') as string },
        { target: { type: 'product', id: NOWHERE }, name: 'An item that no longer exists' },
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
      skipped: [{ target: { type: 'product', id: one.product.id } }],
    });
    expect(await offerRows(one.product.id)).toMatchObject([{ percentBasisPoints: 2000, version: 1 }]);
  });

  it('null ends offers', async () => {
    const one = await priced();
    const two = await priced();
    ok(await save(f.owner, items(one.product.id), percent(2000)));
    const ended = ok(await save(f.owner, [{ productId: one.product.id, expectedVersion: 1 }, ...items(two.product.id)], null));
    expect(ended).toMatchObject({ done: 1, skipped: [{ target: { type: 'product', id: two.product.id } }] });
    expect(await offerRows(one.product.id)).toMatchObject([{ percentBasisPoints: null, version: 2 }]);
  });

  it("asks to end an offer for a Manager, and leaves it running", async () => {
    const { product } = await priced();
    ok(await save(f.owner, items(product.id), percent(2000)));
    expect(ok(await save(f.manager, [{ productId: product.id, expectedVersion: 1 }], null))).toMatchObject({ mode: 'requested', done: 1 });
    expect(await offerRows(product.id)).toMatchObject([{ percentBasisPoints: 2000, version: 1 }]);
  });

  it('leaves the recently changed order alone for several products, not for one', async () => {
    const one = await priced();
    const two = await priced();
    const long = new Date('2026-01-01T00:00:00Z');
    const updated = async () => Promise.all([one, two].map(async ({ product }) => (await f.product(product.id)).updatedAt));
    await db.update(catalogProducts).set({ updatedAt: long });
    expect(ok(await save(f.owner, items(one.product.id, two.product.id), percent(1000)))).toMatchObject({ done: 2 });
    expect(await updated()).toEqual([long, long]);
    ok(await save(f.owner, [{ productId: one.product.id, expectedVersion: 1 }], percent(2000)));
    const [first, second] = await updated();
    expect(first!.getTime()).toBeGreaterThan(long.getTime());
    expect(second).toEqual(long);
  });

  /** A size and a piece, each with its own offer. */
  async function ownOffers() {
    const { product, size } = await priced({ name: 'Anklet' });
    const { product: kada, size: kadaSize } = await f.withSize(f.draft({ name: 'Kada' }), priceColumns);
    const piece = await f.addPiece(kada.id, kadaSize.id, priceColumns);
    await db.insert(catalogOffers).values([
      { sizeId: size.id, priceBeforeGstPaise: 50000 },
      { pieceId: piece.id, priceBeforeGstPaise: 50000 },
    ]);
    const targets = [
      { target: { type: 'size' as const, id: size.id }, expectedVersion: 1 },
      { target: { type: 'piece' as const, id: piece.id }, expectedVersion: 1 },
    ];
    const offers = () => db.select().from(catalogOffers);
    return { size, piece, product, targets, offers };
  }

  it("ends a size's and a piece's own offer for an Owner", async () => {
    const { size, targets, offers } = await ownOffers();
    expect(ok(await save(f.owner, targets, null))).toMatchObject({ mode: 'applied', done: 2, skipped: [] });
    expect((await offers()).map((one) => one.priceBeforeGstPaise)).toEqual([null, null]);
    // Now at version 2: the old one is skipped and named.
    expect(ok(await save(f.owner, [targets[0]!], null))).toMatchObject({
      done: 0,
      skipped: [{ target: { type: 'size', id: size.id }, name: 'Anklet, One size' }],
    });
  });

  it("asks to end them for a Manager, and leaves them running", async () => {
    const { targets, offers } = await ownOffers();
    const token = randomUUID();
    const first = ok(await save(f.manager, targets, null, token));
    expect(first).toMatchObject({ mode: 'requested', done: 2 });
    expect(ok(await save(f.manager, targets, null, token))).toEqual(first);
    expect((await offers()).map((one) => one.priceBeforeGstPaise)).toEqual([50000, 50000]);
    const asked = await db.select().from(changeRequests).where(inArray(changeRequests.targetType, ['size_offer', 'piece_offer']));
    expect(asked.map((one) => [one.targetType, one.status]).sort()).toEqual([['piece_offer', 'pending'], ['size_offer', 'pending']]);
  });

  it('only ends, never sets, an offer on a size or a piece', async () => {
    const { targets, product, offers } = await ownOffers();
    for (const item of targets) {
      expect(await save(f.owner, [item], percent(1000))).toMatchObject({ ok: false, reason: 'invalid_details' });
    }
    const bad = [{ target: { type: 'category' as never, id: product.id }, expectedVersion: 0 }];
    expect(await save(f.owner, bad, null)).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await save(f.owner, [targets[0]!, targets[0]!], null)).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect((await offers()).map((one) => one.priceBeforeGstPaise)).toEqual([50000, 50000]);
  });

  it("counts a Manager's withdrawn request apart from those sent", async () => {
    const one = await priced();
    const two = await priced();
    ok(await save(f.owner, items(one.product.id), percent(2000)));
    const first = [{ productId: one.product.id, expectedVersion: 1 }];
    ok(await save(f.manager, first, percent(1000)));
    // Asking for what is in use takes the waiting request back.
    expect(ok(await save(f.manager, [...first, ...items(two.product.id)], percent(2000)))).toEqual({
      ok: true,
      mode: 'requested',
      done: 1,
      withdrawn: 1,
      skipped: [],
    });
    expect((await requests()).filter((one) => one.status === 'pending').map((one) => one.targetId)).toEqual([two.product.id]);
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

  it('counts the offers asked for where there is none yet', async () => {
    const one = await priced();
    const two = await priced();
    const three = await priced();
    await db.insert(catalogOffers).values({ productId: three.product.id, percentBasisPoints: 1000 });
    ok(await save(f.manager, items(one.product.id, two.product.id), percent(1000)));
    // A change to an offer already listed is shown on its row, not counted.
    ok(await save(f.manager, [{ productId: three.product.id, expectedVersion: 1 }], percent(2000)));
    const read = ok(await listAllOffers(f.owner, deps));
    expect(read.newWaiting).toBe(2);
    expect(read.rows).toMatchObject([{ productId: three.product.id, waiting: true }]);
  });

  it('counts a new offer asked for over an ended one, and never a request to end', async () => {
    const one = await priced();
    const two = await priced();
    await db.insert(catalogOffers).values(
      [one, two].map(({ product }) => ({ productId: product.id, percentBasisPoints: 1000, endsOn: '2026-12-14' })),
    );
    ok(await save(f.manager, [{ productId: one.product.id, expectedVersion: 1 }], percent(2000)));
    ok(await save(f.manager, [{ productId: two.product.id, expectedVersion: 1 }], null));
    expect(await requests()).toHaveLength(2);
    expect(ok(await listAllOffers(f.owner, deps)).newWaiting).toBe(1);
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
