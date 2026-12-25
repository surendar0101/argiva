// Saving, requesting and approving prices. Runs against the throwaway Postgres (pnpm test:integration).
import { catalogProducts, catalogProductSizes, changeRequests, pricingSettings, silverCategories, silverRateHistory } from '@argiva/db';
import { priceBasisKey } from '@argiva/domain';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, designLine, ok, priceColumns } from '../../../test/catalog-fixtures';
import { saveCategory } from './categories';
import { decideRequest, listPendingRequests } from './change-requests';
import { pendingFor } from './pending-for';
import { addPieces, movePiece } from './pieces';
import { savePrice, suggestPrice, type PriceTarget } from './prices';
import { getProduct } from './product-reads';
import { archiveProduct, updateProduct } from './products';
import { setQuantity } from './stock';

const f = catalogFixtures('prices');
beforeAll(() => f.setUp());
afterAll(() => f.tearDown());
afterEach(async () => {
  await db.delete(pricingSettings);
  // Saving the category records its rate; that history would keep the category from being removed.
  await db.delete(silverRateHistory).where(eq(silverRateHistory.categoryId, f.silverId));
  await db.update(silverCategories).set({ ratePaisePerGram: 10000, lines: [designLine], active: true }).where(eq(silverCategories.id, f.silverId));
});

const sizeTarget = (id: string): PriceTarget => ({ type: 'size', id });
const pieceTarget = (id: string): PriceTarget => ({ type: 'piece', id });
const save = (viewer: typeof f.owner, target: PriceTarget, expectedVersion = 1, typedPricePaise?: number) =>
  savePrice(viewer, { target, expectedVersion, ...(typedPricePaise === undefined ? {} : { typedPricePaise }) });

/** A calculator product counted by size: 10 g at Rs 100 a gram plus a Rs 300 design charge is Rs 1300. */
const weighedSize = (over: Parameters<typeof f.addSize>[1] = {}) =>
  f.withSize(f.calculator({ tracking: 'count' }), { weightCentigrams: 1000, ...over });
/** A piece-rate product tracked by piece. */
const pieceRate = () => f.withSize(f.draft());

async function managerRequest(target: PriceTarget, expectedVersion = 1, typedPricePaise?: number) {
  const result = ok(await save(f.manager, target, expectedVersion, typedPricePaise));
  expect(result.status).toBe('requested');
  return (result as { requestId: string }).requestId;
}

describe('suggesting a price', () => {
  it('uses the silver category rate and charges, the weight and the saved settings', async () => {
    const { size } = await weighedSize();
    const first = ok(await suggestPrice(f.owner, sizeTarget(size.id))).result;
    expect(first).toMatchObject({ ok: true, chosenPaise: 130000, finalPaise: 130000, silverValuePaise: 100000 });
    await db.insert(pricingSettings).values({ id: 1, gstEnabled: true, gstRateBasisPoints: 300, gstNumber: 'X', roundingStepPaise: 1000 });
    expect(ok(await suggestPrice(f.manager, sizeTarget(size.id))).result).toMatchObject({ ok: true, chosenPaise: 130000, finalPaise: 133900 });
  });

  it('applies the product charge changes, then the piece changes, to a piece of its own weight', async () => {
    const { product, size } = await f.withSize(
      f.calculator({ lineOverrides: [{ kind: 'change', id: 'design', value: 20000 }] }),
    );
    const piece = await f.addPiece(product.id, size.id, {
      state: 'waiting_price',
      weightCentigrams: 500,
      lineOverrides: [{ kind: 'change', id: 'design', value: 10000 }],
    });
    expect(ok(await suggestPrice(f.owner, pieceTarget(piece.id))).result).toMatchObject({ ok: true, chosenPaise: 60000 });
  });

  it('gives no price without a weight, and none for piece rate, never a guess', async () => {
    const { size } = await weighedSize({ weightCentigrams: null });
    expect(ok(await suggestPrice(f.owner, sizeTarget(size.id))).result).toMatchObject({ ok: false, reason: 'missing_weight' });
    const { size: rateSize } = await pieceRate();
    expect(ok(await suggestPrice(f.owner, sizeTarget(rateSize.id))).result).toMatchObject({ ok: false, reason: 'missing_price' });
  });

  it('keeps working from a deactivated silver category', async () => {
    const { size } = await weighedSize();
    await db.update(silverCategories).set({ active: false }).where(eq(silverCategories.id, f.silverId));
    expect(ok(await suggestPrice(f.owner, sizeTarget(size.id))).result).toMatchObject({ ok: true, chosenPaise: 130000 });
  });

  it('is refused to a Catalog Editor and for something unknown', async () => {
    const { size } = await weighedSize();
    expect(await suggestPrice(f.editor, sizeTarget(size.id))).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await suggestPrice(f.owner, sizeTarget(crypto.randomUUID()))).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await suggestPrice(f.owner, { type: 'other', id: size.id } as unknown as PriceTarget)).toMatchObject({ ok: false });
  });
});

describe('saving a price as the Owner', () => {
  it('applies the suggestion, raises the price version only, and records it', async () => {
    const { product, size } = await weighedSize({ quantity: 3 });
    const result = ok(await save(f.owner, sizeTarget(size.id)));
    expect(result).toMatchObject({ status: 'applied', id: size.id, version: 2 });
    const row = await f.size(size.id);
    expect(row).toMatchObject({ priceBeforeGstPaise: 130000, priceFinalPaise: 130000, priceHandSet: false, pricedBy: f.owner.id, version: 1, priceVersion: 2 });
    expect(row.pricedAt).toBeInstanceOf(Date);
    expect(row.priceInput).toMatchObject({ method: 'calculator', weightCentigrams: 1000, ratePaisePerGram: 10000 });
    expect((await f.audit(size.id)).at(-1)).toMatchObject({
      action: 'price.saved',
      userId: f.owner.id,
      details: { productId: product.id, targetType: 'size_price', priceVersion: 2, fromFinalPaise: null, toFinalPaise: 130000 },
    });
  });

  it('marks a typed price over the suggestion as hand-set', async () => {
    const { size } = await weighedSize();
    ok(await save(f.owner, sizeTarget(size.id), 1, 125000));
    expect(await f.size(size.id)).toMatchObject({ priceBeforeGstPaise: 125000, priceHandSet: true });
  });

  it('needs a typed price for piece rate, and a weight for the calculator', async () => {
    const { size } = await pieceRate();
    expect(await save(f.owner, sizeTarget(size.id))).toMatchObject({ ok: false, reason: 'no_price', message: 'Type a price for this item.' });
    ok(await save(f.owner, sizeTarget(size.id), 1, 80000));
    expect(await f.size(size.id)).toMatchObject({ priceBeforeGstPaise: 80000, priceHandSet: false, priceVersion: 2 });
    const { size: light } = await weighedSize({ weightCentigrams: null });
    expect(await save(f.owner, sizeTarget(light.id), 1, 100000)).toMatchObject({ ok: false, reason: 'no_price' });
  });

  it('refuses bad prices, an old price version and a size of a calculator product tracked by piece', async () => {
    const { size } = await weighedSize();
    for (const typed of [0, -1, 1.5, 2 ** 40, '100' as unknown as number]) {
      expect(await save(f.owner, sizeTarget(size.id), 1, typed)).toMatchObject({ ok: false, reason: 'invalid_price' });
    }
    expect(await save(f.owner, sizeTarget(size.id), 2)).toMatchObject({ ok: false, reason: 'stale' });
    expect(await save(f.owner, sizeTarget(size.id), 1.5)).toMatchObject({ ok: false, reason: 'invalid_details' });
    const { size: byPiece } = await f.withSize(f.calculator());
    expect(await save(f.owner, sizeTarget(byPiece.id), 1, 100000)).toMatchObject({ ok: false, reason: 'wrong_target' });
    expect((await f.size(size.id)).priceInput).toBeNull();
  });

  it('takes nothing but the typed price from the sender', async () => {
    const { size } = await weighedSize();
    const sneaky = { target: sizeTarget(size.id), expectedVersion: 1, price: { finalPaise: 1 }, basisKey: 'x', input: { method: 'piece_rate' } };
    ok(await savePrice(f.owner, sneaky as unknown as Parameters<typeof savePrice>[1]));
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 130000 });
  });

  it('says nothing changed when the price is the same', async () => {
    const { size } = await weighedSize();
    ok(await save(f.owner, sizeTarget(size.id)));
    expect(await save(f.owner, sizeTarget(size.id), 2)).toMatchObject({ ok: false, reason: 'nothing_changed' });
  });

  it('refuses a Catalog Editor and support', async () => {
    const { size } = await weighedSize();
    for (const viewer of [f.editor, f.support]) {
      expect(await save(viewer, sizeTarget(size.id))).toMatchObject({ ok: false, reason: 'forbidden' });
    }
    expect((await f.size(size.id)).priceInput).toBeNull();
  });

  it('prices a waiting piece and makes it available', async () => {
    const { product, size } = await f.withSize(f.calculator());
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price', weightCentigrams: 1000 });
    expect(ok(await save(f.owner, pieceTarget(piece.id)))).toMatchObject({ status: 'applied', version: 2 });
    expect(await f.piece(piece.id)).toMatchObject({ state: 'available', priceFinalPaise: 130000, priceVersion: 2, version: 2 });
  });
});

describe('asking for a price as a Manager', () => {
  it('records a request and keeps the old price until approval', async () => {
    const { product, size } = await weighedSize(priceColumns);
    const requestId = await managerRequest(sizeTarget(size.id));
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 82400, priceVersion: 1 });
    const request = await f.request(requestId);
    expect(request).toMatchObject({ targetType: 'size_price', targetId: size.id, baseVersion: 1, status: 'pending', requestedBy: f.manager.id });
    expect(request.before).toMatchObject({ finalPaise: 82400 });
    const after = request.after as { name: string; productId: string; price: { finalPaise: number; input: never }; basisKey: string };
    expect(after).toMatchObject({ name: 'Kada', productId: product.id, price: { finalPaise: 130000, handSet: false } });
    expect(after.basisKey).toBe(priceBasisKey(after.price.input));
    expect((await f.audit(requestId)).map((row) => row.action)).toEqual(['change_request.created']);
  });

  it('is listed with the product, the size and the old and new price, and shown on the product', async () => {
    const { product, size } = await f.withSize(f.calculator({ tracking: 'count', sizeListId: f.listId }), {
      sizeValueId: f.size12,
      weightCentigrams: 1000,
    });
    const requestId = await managerRequest(sizeTarget(size.id));
    const listed = ok(await listPendingRequests(f.owner)).requests.find((request) => request.id === requestId);
    expect(listed).toMatchObject({
      targetType: 'size_price',
      targetId: size.id,
      name: 'Kada',
      target: 'Size 12',
      product: { id: product.id, code: product.code },
      before: null,
      after: { finalPaise: 130000 },
      stale: false,
      nameTaken: false,
      requestedBy: { id: f.manager.id },
    });
    expect(await pendingFor(f.manager, 'size_price', size.id)).toMatchObject({ ok: true, own: true, request: { id: requestId } });
    const view = ok(await getProduct(f.manager, product.id)).product;
    expect(view.pendingPriceRequests).toMatchObject([
      { id: requestId, targetType: 'size_price', targetId: size.id, price: { finalPaise: 130000 }, requestedBy: { id: f.manager.id } },
    ]);
  });

  it('names a piece by its code', async () => {
    const { product, size } = await f.withSize(f.calculator());
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price', weightCentigrams: 1000 });
    const requestId = await managerRequest(pieceTarget(piece.id));
    const listed = ok(await listPendingRequests(f.owner)).requests.find((request) => request.id === requestId);
    expect(listed).toMatchObject({ targetType: 'piece_price', target: `Piece ${piece.code}` });
  });

  it('replaces an older request with a newer one, and withdraws their own when sending the price in use', async () => {
    const { size } = await weighedSize();
    const first = await managerRequest(sizeTarget(size.id), 1, 120000);
    const second = await managerRequest(sizeTarget(size.id), 1, 125000);
    expect(await f.request(first)).toMatchObject({ status: 'superseded' });
    expect((await f.audit(first)).at(-1)).toMatchObject({ action: 'change_request.superseded', details: { replacedBy: second } });
    expect(await decideRequest(f.owner, first, 'approve')).toMatchObject({ ok: false, reason: 'superseded' });
    ok(await decideRequest(f.owner, second, 'approve'));
    expect(await f.size(size.id)).toMatchObject({ priceBeforeGstPaise: 125000, priceVersion: 2 });
    const third = await managerRequest(sizeTarget(size.id), 2, 120000);
    expect(ok(await save(f.manager, sizeTarget(size.id), 2, 125000))).toMatchObject({ status: 'withdrawn', requestId: third });
    expect(await save(f.manager, sizeTarget(size.id), 2, 125000)).toMatchObject({ ok: false, reason: 'nothing_changed' });
  });

  it('refuses the same request again as nothing changed, saying it is already waiting, and keeps the first', async () => {
    const { size } = await weighedSize();
    const first = await managerRequest(sizeTarget(size.id), 1, 120000);
    const again = await save(f.manager, sizeTarget(size.id), 1, 120000);
    expect(again).toMatchObject({ ok: false, reason: 'nothing_changed' });
    expect((again as { message?: string }).message).toContain('already waiting');
    expect(await f.request(first)).toMatchObject({ status: 'pending' });
    // A different price still replaces it.
    const other = await managerRequest(sizeTarget(size.id), 1, 125000);
    expect(await f.request(first)).toMatchObject({ status: 'superseded' });
    expect(await f.request(other)).toMatchObject({ status: 'pending' });
  });

  it('is replaced when the Owner saves a price', async () => {
    const { size } = await weighedSize();
    const requestId = await managerRequest(sizeTarget(size.id), 1, 120000);
    ok(await save(f.owner, sizeTarget(size.id), 1, 110000));
    expect(await f.request(requestId)).toMatchObject({ status: 'superseded' });
  });
});

describe('deciding a price request', () => {
  it('approves: applies the price worked out again, and records both', async () => {
    const { product, size } = await weighedSize();
    const requestId = await managerRequest(sizeTarget(size.id));
    const decided = ok(await decideRequest(f.owner, requestId, 'approve', 'Fine'));
    expect(decided).toMatchObject({ status: 'approved', targetType: 'size_price', targetId: size.id, version: 2 });
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 130000, pricedBy: f.owner.id, priceVersion: 2 });
    expect(await f.request(requestId)).toMatchObject({ status: 'approved', decidedBy: f.owner.id, note: 'Fine' });
    expect((await f.audit(size.id)).at(-1)).toMatchObject({
      action: 'price.saved',
      details: { productId: product.id, requestId, requestedBy: f.manager.id },
    });
    expect((await f.audit(requestId)).at(-1)).toMatchObject({ action: 'change_request.approved' });
  });

  it('rejects and changes nothing', async () => {
    const { size } = await weighedSize();
    const requestId = await managerRequest(sizeTarget(size.id));
    expect(ok(await decideRequest(f.owner, requestId, 'reject'))).toMatchObject({ status: 'rejected' });
    expect(await f.size(size.id)).toMatchObject({ priceInput: null, priceVersion: 1 });
  });

  it('is only for the Owner', async () => {
    const { size } = await weighedSize();
    const requestId = await managerRequest(sizeTarget(size.id));
    expect(await decideRequest(f.manager, requestId, 'approve')).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  const changes: [string, (product: { id: string }, size: { id: string }) => Promise<unknown>][] = [
    ['the silver rate', () => db.update(silverCategories).set({ ratePaisePerGram: 11000 }).where(eq(silverCategories.id, f.silverId))],
    [
      'a charge of the silver category',
      () => db.update(silverCategories).set({ lines: [{ ...designLine, value: 31000 }] }).where(eq(silverCategories.id, f.silverId)),
    ],
    [
      "the product's charge changes",
      (product) =>
        db.update(catalogProducts).set({ lineOverrides: [{ kind: 'change', id: 'design', value: 1 }] }).where(eq(catalogProducts.id, product.id)),
    ],
    ['rounding', () => db.insert(pricingSettings).values({ id: 1, roundingStepPaise: 1000 })],
    ['GST', () => db.insert(pricingSettings).values({ id: 1, gstEnabled: true, gstNumber: 'X' })],
    ['the weight', (_product, size) => db.update(catalogProductSizes).set({ weightCentigrams: 1100 }).where(eq(catalogProductSizes.id, size.id))],
    ['the price itself', (_product, size) => db.update(catalogProductSizes).set({ priceVersion: 2 }).where(eq(catalogProductSizes.id, size.id))],
  ];
  it.each(changes)('is refused as out of date after a change to %s', async (_what, change) => {
    const { product, size } = await weighedSize();
    const requestId = await managerRequest(sizeTarget(size.id));
    await change(product, size);
    const listed = ok(await listPendingRequests(f.owner)).requests.find((request) => request.id === requestId);
    expect(listed?.stale).toBe(true);
    expect(await decideRequest(f.owner, requestId, 'approve')).toMatchObject({ ok: false, reason: 'stale' });
    expect(await f.request(requestId)).toMatchObject({ status: 'pending' });
    expect((await f.size(size.id)).priceInput).toBeNull();
    // It can still be rejected.
    ok(await decideRequest(f.owner, requestId, 'reject'));
  });

  it('is still approved after restocking', async () => {
    const { size } = await weighedSize();
    const requestId = await managerRequest(sizeTarget(size.id));
    ok(await setQuantity(f.editor, { sizeId: size.id, expectedVersion: 1, quantity: 5 }));
    ok(await decideRequest(f.owner, requestId, 'approve'));
    expect(await f.size(size.id)).toMatchObject({ quantity: 5, priceFinalPaise: 130000 });
  });

  it.each(['sold', 'withdrawn'] as const)(
    'saves the price of a piece %s while its request waited and does not bring it back (review focus 4)',
    async (to) => {
      const { product, size } = await f.withSize(f.calculator());
      const priced = await f.addPiece(product.id, size.id, { ...priceColumns, state: 'available', weightCentigrams: 1000 });
      const requestId = await managerRequest(pieceTarget(priced.id));
      ok(await movePiece(f.editor, { pieceId: priced.id, expectedVersion: 1, to }));
      ok(await decideRequest(f.owner, requestId, 'approve'));
      expect(await f.piece(priced.id)).toMatchObject({ state: to, priceFinalPaise: 130000, priceVersion: 2 });
    },
  );

  it('leaves a withdrawn piece that was waiting for a price withdrawn', async () => {
    const { product, size } = await f.withSize(f.calculator());
    const waiting = await f.addPiece(product.id, size.id, { state: 'waiting_price', weightCentigrams: 1000 });
    const requestId = await managerRequest(pieceTarget(waiting.id));
    ok(await movePiece(f.editor, { pieceId: waiting.id, expectedVersion: 1, to: 'withdrawn' }));
    ok(await decideRequest(f.owner, requestId, 'approve'));
    expect(await f.piece(waiting.id)).toMatchObject({ state: 'withdrawn', priceFinalPaise: 130000 });
  });

  it('keeps a piece put back waiting for its own request, not its size’s price', async () => {
    const { product, size } = await f.withSize(f.draft(), priceColumns);
    const piece = await f.addPiece(product.id, size.id, { state: 'sold', weightCentigrams: null });
    const requestId = await managerRequest(pieceTarget(piece.id), 1, 90000);
    ok(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, to: 'available' }));
    expect(await f.piece(piece.id)).toMatchObject({ state: 'waiting_price', priceInput: null, priceVersion: 1 });
    ok(await decideRequest(f.owner, requestId, 'approve'));
    expect(await f.piece(piece.id)).toMatchObject({ state: 'available', priceFinalPaise: 90000 });
  });
});

describe('saved prices stay as they are', () => {
  it('a later rate, charge, rounding or GST change changes no saved price', async () => {
    const { size } = await weighedSize();
    const { product: other, size: otherSize } = await f.withSize(f.calculator());
    const piece = await f.addPiece(other.id, otherSize.id, { state: 'waiting_price', weightCentigrams: 1000 });
    ok(await save(f.owner, sizeTarget(size.id)));
    ok(await save(f.owner, pieceTarget(piece.id)));
    const before = [await f.size(size.id), await f.piece(piece.id)];
    const [silver] = await db.select().from(silverCategories).where(eq(silverCategories.id, f.silverId));
    ok(
      await saveCategory(f.owner, {
        id: f.silverId,
        expectedVersion: silver!.version,
        name: silver!.name,
        ratePaisePerGram: 20000,
        purity: silver!.purity,
        purityVerified: silver!.purityVerified,
        finish: silver!.finish,
        lines: [{ ...designLine, value: 50000 }],
        active: true,
      }),
    );
    await db.insert(pricingSettings).values({ id: 1, gstEnabled: true, gstNumber: 'X', roundingStepPaise: 5000, roundingMode: 'up' });
    expect([await f.size(size.id), await f.piece(piece.id)]).toEqual(before);
  });
});

describe('plan decisions 1 and 2: pieces and their size price', () => {
  it('a new piece copies the size price, and a later size price leaves it alone (decision 1)', async () => {
    const { product, size } = await pieceRate();
    ok(await save(f.owner, sizeTarget(size.id), 1, 80000));
    ok(await addPieces(f.editor, { productId: product.id, expectedVersion: 1, sizeId: size.id, count: 1 }));
    const [piece] = await f.pieces(product.id);
    expect(piece).toMatchObject({ state: 'available', priceBeforeGstPaise: 80000 });
    ok(await save(f.owner, sizeTarget(size.id), 2, 90000));
    expect(await f.piece(piece!.id)).toEqual(piece);
  });

  it("a size price prices that size's waiting pieces and no others (decision 2)", async () => {
    const { product, size } = await pieceRate();
    const otherSize = await f.addSize(product.id, { sizeValueId: f.size12 });
    const waiting = await f.addPiece(product.id, size.id, { state: 'waiting_price', weightCentigrams: null });
    const elsewhere = await f.addPiece(product.id, otherSize.id, { state: 'waiting_price', weightCentigrams: null });
    const own = await f.addPiece(product.id, size.id, { ...priceColumns, priceBeforeGstPaise: 70000, state: 'available' });
    const sold = await f.addPiece(product.id, size.id, { state: 'sold', weightCentigrams: null });
    const asked = await f.addPiece(product.id, size.id, { state: 'waiting_price', weightCentigrams: null });
    const pieceRequest = await managerRequest(pieceTarget(asked.id), 1, 95000);
    const sizeRequest = await managerRequest(sizeTarget(size.id), 1, 90000);
    ok(await decideRequest(f.owner, sizeRequest, 'approve'));
    expect(await f.piece(waiting.id)).toMatchObject({ state: 'available', priceBeforeGstPaise: 90000, priceVersion: 2, version: 2, pricedBy: f.owner.id });
    expect(await f.piece(elsewhere.id)).toMatchObject({ state: 'waiting_price', priceInput: null });
    expect(await f.piece(own.id)).toMatchObject({ priceBeforeGstPaise: 70000, priceVersion: 1 });
    expect(await f.piece(sold.id)).toMatchObject({ state: 'sold', priceInput: null });
    // One with its own request waits for the answer to that, and it can still be approved.
    expect(await f.piece(asked.id)).toMatchObject({ state: 'waiting_price', priceInput: null, priceVersion: 1 });
    // Not by the way round either: withdrawn and put back.
    ok(await movePiece(f.owner, { pieceId: asked.id, expectedVersion: 1, to: 'withdrawn' }));
    ok(await movePiece(f.owner, { pieceId: asked.id, expectedVersion: 2, to: 'available' }));
    expect(await f.piece(asked.id)).toMatchObject({ state: 'waiting_price', priceInput: null, priceVersion: 1 });
    ok(await decideRequest(f.owner, pieceRequest, 'approve'));
    expect(await f.piece(asked.id)).toMatchObject({ state: 'available', priceBeforeGstPaise: 95000 });
    expect((await f.audit(waiting.id)).at(-1)).toMatchObject({ action: 'price.saved', details: { fromSize: size.id } });
  });
});

describe('archived products and changed structure', () => {
  it('no price can be suggested, saved, asked for or approved on an archived product', async () => {
    const { product, size } = await weighedSize();
    const requestId = await managerRequest(sizeTarget(size.id));
    await f.setState(product.id, 'archived');
    for (const viewer of [f.owner, f.manager]) {
      expect(await save(viewer, sizeTarget(size.id))).toMatchObject({ ok: false, reason: 'archived' });
    }
    expect(await suggestPrice(f.owner, sizeTarget(size.id))).toMatchObject({ ok: false, reason: 'archived' });
    expect(await decideRequest(f.owner, requestId, 'approve')).toMatchObject({ ok: false, reason: 'archived' });
    expect((await f.size(size.id)).priceInput).toBeNull();
  });

  it('archiving sets aside waiting price requests, and says so', async () => {
    const { product, size } = await f.withSize(f.calculator());
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price', weightCentigrams: 1000 });
    const { product: counted, size: countedSize } = await weighedSize();
    const pieceRequest = await managerRequest(pieceTarget(piece.id));
    const sizeRequest = await managerRequest(sizeTarget(countedSize.id));
    ok(await archiveProduct(f.owner, { id: product.id, expectedVersion: 1 }));
    ok(await archiveProduct(f.manager, { id: counted.id, expectedVersion: 1 }));
    for (const id of [pieceRequest, sizeRequest]) {
      expect(await f.request(id)).toMatchObject({ status: 'superseded' });
      expect((await f.audit(id)).at(-1)).toMatchObject({ action: 'change_request.superseded' });
    }
  });

  it('changing the way of tracking or pricing sets aside waiting size requests and clears size weights', async () => {
    const { product, size } = await weighedSize();
    const requestId = await managerRequest(sizeTarget(size.id));
    ok(await updateProduct(f.owner, { ...f.draft({ tracking: 'count', code: product.code }), id: product.id, expectedVersion: 1 }));
    expect(await f.request(requestId)).toMatchObject({ status: 'superseded' });
    expect(await f.size(size.id)).toMatchObject({ weightCentigrams: null, version: 2 });
    const { product: again, size: againSize } = await weighedSize();
    ok(await updateProduct(f.owner, { ...f.calculator({ tracking: 'piece', code: again.code }), id: again.id, expectedVersion: 1 }));
    expect((await f.size(againSize.id)).weightCentigrams).toBeNull();
  });

  it('a price request whose size is gone is left out and cannot be decided', async () => {
    const { size } = await weighedSize();
    const requestId = await managerRequest(sizeTarget(size.id));
    await db.update(changeRequests).set({ targetId: crypto.randomUUID() }).where(and(eq(changeRequests.id, requestId)));
    expect(ok(await listPendingRequests(f.owner)).requests.some((request) => request.id === requestId)).toBe(false);
    expect(await decideRequest(f.owner, requestId, 'approve')).toMatchObject({ ok: false, reason: 'not_found' });
    await db.delete(changeRequests).where(eq(changeRequests.id, requestId));
  });
});

describe('safeguards on price requests', () => {
  const listed = async (requestId: string) =>
    ok(await listPendingRequests(f.owner)).requests.find((request) => request.id === requestId);

  it.each([
    ['finalPaise', 1],
    ['beforeGstPaise', 1],
    ['handSet', true],
  ] as const)('refuses as out of date when the stored %s differs from the price worked out now', async (key, value) => {
    const { size } = await weighedSize();
    const requestId = await managerRequest(sizeTarget(size.id));
    const after = (await f.request(requestId)).after as { price: Record<string, unknown> };
    await db
      .update(changeRequests)
      .set({ after: { ...after, price: { ...after.price, [key]: value } } })
      .where(eq(changeRequests.id, requestId));
    expect(await listed(requestId)).toMatchObject({ stale: true });
    expect(await decideRequest(f.owner, requestId, 'approve')).toMatchObject({ ok: false, reason: 'stale' });
    expect((await f.size(size.id)).priceInput).toBeNull();
  });

  it.each([[{}], [{ price: null }], [{ price: { finalPaise: 'x' } }], [null]])(
    'lists a request with an unreadable price (%j) as out of date, shows the product, and lets it be rejected',
    async (after) => {
      const { product, size } = await weighedSize();
      const requestId = await managerRequest(sizeTarget(size.id));
      await db
        .update(changeRequests)
        .set({ after: sql`${JSON.stringify(after)}::jsonb` })
        .where(eq(changeRequests.id, requestId));
      expect(await listed(requestId)).toMatchObject({ stale: true, after: null, product: { code: product.code } });
      expect(ok(await getProduct(f.owner, product.id)).product.pendingPriceRequests).toMatchObject([{ id: requestId, price: null }]);
      expect(await decideRequest(f.owner, requestId, 'approve')).toMatchObject({ ok: false, reason: 'stale' });
      expect(await decideRequest(f.owner, requestId, 'reject')).toMatchObject({ ok: true });
    },
  );

  it('tells a Manager sending the price in use that another request is still waiting', async () => {
    const { size } = await weighedSize();
    ok(await save(f.owner, sizeTarget(size.id)));
    const other = await f.addPerson('manager');
    const theirs = ok(await save(other, sizeTarget(size.id), 2, 125000)) as { requestId: string };
    expect(await save(f.manager, sizeTarget(size.id), 2)).toMatchObject({
      ok: false,
      reason: 'nothing_changed',
      message: expect.stringContaining('Another request for this is still waiting for the Owner.') as string,
    });
    expect((await f.request(theirs.requestId)).status).toBe('pending');
  });

  it('says how many waiting pieces a piece-rate size price will make available', async () => {
    const { product, size } = await pieceRate();
    await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    await f.addPiece(product.id, size.id, { state: 'withdrawn' });
    // Has its own request, so the size's price leaves it alone.
    const asked = await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    await managerRequest(pieceTarget(asked.id), 1, 95000);
    const requestId = await managerRequest(sizeTarget(size.id), 1, 80000);
    expect(await listed(requestId)).toMatchObject({ waitingPieces: 2 });
    const { size: counted } = await weighedSize();
    expect(await listed(await managerRequest(sizeTarget(counted.id)))).toMatchObject({ waitingPieces: 0 });
  });
});
