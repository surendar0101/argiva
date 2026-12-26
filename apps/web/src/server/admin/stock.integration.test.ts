// Sizes, quantities and the low-stock limit. Runs against the throwaway Postgres (pnpm test:integration).
import { changeRequests, stockSettings } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import { SIZE_PRICE_WAITING } from '../../lib/refusal-messages';
import { addPieces, movePiece } from './pieces';
import { listProducts } from './product-reads';
import { saveLowStockLimit, saveSizes, setQuantity } from './stock';

const f = catalogFixtures('stock');
beforeAll(() => f.setUp());
afterAll(() => f.tearDown());

const roles = ['owner', 'manager', 'catalog_editor', 'support'] as const;
const person = (role: (typeof roles)[number]) =>
  ({ owner: f.owner, manager: f.manager, catalog_editor: f.editor, support: f.support })[role];

// Only a calculator product counted by size takes a weight per size.
const sized = () => f.make(f.calculator({ tracking: 'count', sizeListId: f.listId }));
const weighed = (over: Parameters<typeof f.addSize>[1] = {}) =>
  f.withSize(f.calculator({ tracking: 'count' }), over);
const counted = (over: Parameters<typeof f.addSize>[1] = {}) => f.withSize(f.draft({ tracking: 'count' }), over);

describe('ticking sizes', () => {
  it('adds, reweighs and removes size rows, bumping the product version and recording it', async () => {
    const product = await sized();
    const first = ok(
      await saveSizes(f.editor, {
        productId: product.id,
        expectedVersion: 1,
        sizes: [{ sizeValueId: f.size12, weightCentigrams: 500 }, { sizeValueId: f.size14 }],
      }),
    );
    expect(first.version).toBe(2);
    const before = await f.sizes(product.id);
    expect(before.map((s) => [s.sizeValueId, s.weightCentigrams]).sort()).toEqual(
      [[f.size12, 500], [f.size14, null]].sort(),
    );
    ok(await saveSizes(f.owner, { productId: product.id, expectedVersion: 2, sizes: [{ sizeValueId: f.size12, weightCentigrams: 600 }] }));
    const [kept, ...rest] = await f.sizes(product.id);
    expect(rest).toEqual([]);
    expect(kept).toMatchObject({ sizeValueId: f.size12, weightCentigrams: 600, version: 2, priceVersion: 1 });
    expect((await f.product(product.id)).version).toBe(3);
    expect((await f.audit(product.id)).map((row) => row.action)).toEqual([
      'product.saved',
      'stock.sizes_saved',
      'stock.sizes_saved',
    ]);
  });

  const reweigh = (productId: string, weightCentigrams: number | undefined, expectedVersion = 1) =>
    saveSizes(f.owner, { productId, expectedVersion, sizes: [{ sizeValueId: null, weightCentigrams }] });

  it.each([
    ['changes', 900],
    ['is cleared', undefined],
  ])('clears the price of a calculator size when its weight %s', async (_, weight) => {
    const { product, size } = await weighed({ ...priceColumns, pricedBy: f.owner.id, pricedAt: new Date(), quantity: 3, weightCentigrams: 500 });
    const requestId = await f.pendingRequest('size_price', size.id);
    ok(await reweigh(product.id, weight));
    expect(await f.size(size.id)).toMatchObject({
      weightCentigrams: weight ?? null,
      quantity: 3,
      version: 2,
      priceVersion: 2,
      priceBeforeGstPaise: null,
      priceFinalPaise: null,
      priceHandSet: null,
      priceInput: null,
      pricedBy: null,
      pricedAt: null,
    });
    expect((await f.request(requestId)).status).toBe('superseded');
    expect(await f.audit(requestId)).toMatchObject([
      { action: 'change_request.superseded', details: { targetType: 'size_price', itemId: size.id, replacedBy: null } },
    ]);
    expect((await f.audit(product.id)).at(-1)!.details).toMatchObject({
      clearedPrices: JSON.stringify([{ sizeValueId: null, finalPaise: 82400 }]),
      removedPrices: '[]',
    });
  });

  it('supersedes the waiting price of a reweighed size without a price, and leaves its price version', async () => {
    const { product, size } = await weighed({ weightCentigrams: 500 });
    const requestId = await f.pendingRequest('size_price', size.id);
    ok(await reweigh(product.id, 900));
    expect(await f.size(size.id)).toMatchObject({ version: 2, priceVersion: 1 });
    expect((await f.request(requestId)).status).toBe('superseded');
  });

  it.each(['editor', 'manager'] as const)('refuses a new weight from the %s while a price for the size waits', async (who) => {
    const { product, size } = await weighed({ weightCentigrams: 500 });
    const requestId = await f.pendingRequest('size_price', size.id);
    const save = (viewer: typeof f.owner, weightCentigrams: number) =>
      saveSizes(viewer, { productId: product.id, expectedVersion: 1, sizes: [{ sizeValueId: null, weightCentigrams }] });
    expect(await save(f[who], 900)).toMatchObject({ reason: 'price_protected', message: SIZE_PRICE_WAITING });
    expect(await f.size(size.id)).toMatchObject({ weightCentigrams: 500, version: 1 });
    expect((await f.request(requestId)).status).toBe('pending');
    // Decided, the weight may change again.
    await db.update(changeRequests).set({ status: 'rejected', decidedAt: new Date() }).where(eq(changeRequests.id, requestId));
    ok(await save(f[who], 900));
  });

  it('leaves the price and request of a size whose weight is the same', async () => {
    const product = await sized();
    const size = await f.addSize(product.id, { sizeValueId: f.size12, weightCentigrams: 500, ...priceColumns });
    const requestId = await f.pendingRequest('size_price', size.id);
    ok(
      await saveSizes(f.owner, {
        productId: product.id,
        expectedVersion: 1,
        sizes: [{ sizeValueId: f.size12, weightCentigrams: 500 }, { sizeValueId: f.size14 }],
      }),
    );
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 82400, priceVersion: 1, version: 1 });
    expect((await f.request(requestId)).status).toBe('pending');
  });

  it('records the price of a removed size', async () => {
    const product = await sized();
    await f.addSize(product.id, { sizeValueId: f.size12, ...priceColumns });
    await f.addSize(product.id, { sizeValueId: f.size14 });
    ok(await saveSizes(f.owner, { productId: product.id, expectedVersion: 1, sizes: [] }));
    expect((await f.audit(product.id)).at(-1)!.details).toMatchObject({
      removedPrices: JSON.stringify([{ sizeValueId: f.size12, finalPaise: 82400 }]),
      clearedPrices: '[]',
    });
  });

  it.each([
    ['a piece-rate product counted by size', () => f.draft({ tracking: 'count' })],
    ['a piece-rate product by piece', () => f.draft()],
    ['a calculator product by piece', () => f.calculator()],
  ])('refuses a size weight on %s, but not a size without one', async (_, draft) => {
    const product = await f.make(draft());
    const result = await reweigh(product.id, 900);
    expect(result).toMatchObject({ ok: false, reason: 'invalid_item_weight' });
    expect((result as { message: string }).message).toContain('worked out price');
    expect(await f.sizes(product.id)).toEqual([]);
    ok(await reweigh(product.id, undefined));
  });

  it('lets a draft calculator size wait for its weight', async () => {
    const product = await f.make(f.calculator({ tracking: 'count' }));
    ok(await reweigh(product.id, undefined));
  });

  it.each<[string, () => unknown]>([
    ['a size of another list', () => [{ sizeValueId: f.otherSize }]],
    ['an unknown size', () => [{ sizeValueId: NOWHERE }]],
    ['a retired size', () => [{ sizeValueId: f.retiredSize }]],
    ['one size beside the sizes', () => [{ sizeValueId: f.size12 }, { sizeValueId: null }]],
    ['one size on a sized product', () => [{ sizeValueId: null }]],
    ['the same size twice', () => [{ sizeValueId: f.size12 }, { sizeValueId: f.size12 }]],
    ['no list', () => 'all'],
  ])('refuses %s', async (_, sizes) => {
    const product = await sized();
    const result = await saveSizes(f.owner, { productId: product.id, expectedVersion: 1, sizes: sizes() as never });
    expect(result).toMatchObject({ ok: false, reason: 'invalid_sizes' });
    expect(await f.sizes(product.id)).toEqual([]);
  });

  it('keeps a size retired after it was ticked', async () => {
    const product = await sized();
    await f.addSize(product.id, { sizeValueId: f.retiredSize });
    ok(await saveSizes(f.owner, { productId: product.id, expectedVersion: 1, sizes: [{ sizeValueId: f.retiredSize }, { sizeValueId: f.size12 }] }));
  });

  it('gives a product without a size list only its one size', async () => {
    const product = await f.make();
    expect(await saveSizes(f.owner, { productId: product.id, expectedVersion: 1, sizes: [{ sizeValueId: f.size12 }] })).toMatchObject({
      reason: 'invalid_sizes',
    });
    ok(await saveSizes(f.owner, { productId: product.id, expectedVersion: 1, sizes: [{ sizeValueId: null }] }));
    expect(await f.sizes(product.id)).toMatchObject([{ sizeValueId: null }]);
  });

  it.each([0, -1, 1.5, 10_000_001, '5'])('refuses the weight %j', async (weight) => {
    const product = await sized();
    const result = await saveSizes(f.owner, {
      productId: product.id,
      expectedVersion: 1,
      sizes: [{ sizeValueId: f.size12, weightCentigrams: weight as number }],
    });
    expect(result).toMatchObject({ ok: false, reason: 'invalid_item_weight' });
    expect((result as { message: string }).message).toContain('100000 g');
  });

  it.each(['stock', 'an available piece', 'a sold piece', 'a withdrawn piece'])(
    'refuses to untick a size with %s (review focus 3)',
    async (held) => {
      const product = await sized();
      const size = await f.addSize(product.id, { sizeValueId: f.size12, quantity: held === 'stock' ? 1 : 0 });
      if (held !== 'stock') await f.addPiece(product.id, size.id, { state: held.split(' ')[1] as 'sold' });
      const result = await saveSizes(f.owner, { productId: product.id, expectedVersion: 1, sizes: [{ sizeValueId: f.size14 }] });
      expect(result).toMatchObject({ ok: false, reason: 'size_in_use' });
      expect((result as { message: string }).message).toContain('12');
      expect(await f.sizes(product.id)).toMatchObject([{ id: size.id }]);
    },
  );

  it('sets aside, and records, the price waiting for a size that is removed', async () => {
    const product = await sized();
    const size = await f.addSize(product.id, { sizeValueId: f.size12, ...priceColumns });
    const requestId = await f.pendingRequest('size_price', size.id);
    ok(await saveSizes(f.owner, { productId: product.id, expectedVersion: 1, sizes: [] }));
    expect(await f.sizes(product.id)).toEqual([]);
    expect((await f.request(requestId)).status).toBe('superseded');
    expect(await f.audit(requestId)).toMatchObject([
      { action: 'change_request.superseded', userId: f.owner.id, details: { targetType: 'size_price', itemId: size.id, replacedBy: null } },
    ]);
  });

  it('refuses an out-of-date save and one that changes nothing', async () => {
    const product = await sized();
    const sizes = [{ sizeValueId: f.size12, weightCentigrams: 100 }];
    ok(await saveSizes(f.owner, { productId: product.id, expectedVersion: 1, sizes }));
    expect(await saveSizes(f.owner, { productId: product.id, expectedVersion: 1, sizes: [] })).toMatchObject({ reason: 'stale' });
    expect(await saveSizes(f.owner, { productId: product.id, expectedVersion: 2, sizes })).toMatchObject({ reason: 'nothing_changed' });
  });

  it.each(roles)('is a details change: %s', async (role) => {
    for (const state of ['draft', 'published', 'archived'] as const) {
      const product = await sized();
      await f.setState(product.id, state);
      const result = await saveSizes(person(role), { productId: product.id, expectedVersion: 1, sizes: [{ sizeValueId: f.size12 }] });
      const allowed = state !== 'archived' && (role === 'owner' || role === 'manager' || (role === 'catalog_editor' && state === 'draft'));
      expect(result.ok, `${role} ${state}`).toBe(allowed);
      if (state === 'archived' && role !== 'support') expect(result).toMatchObject({ reason: 'archived' });
    }
  });
});

describe('quantities', () => {
  it('saves a quantity, bumping only the stock version', async () => {
    const { product, size } = await counted(priceColumns);
    expect(ok(await setQuantity(f.editor, { sizeId: size.id, expectedVersion: 1, quantity: 100_000 })).version).toBe(2);
    expect(await f.size(size.id)).toMatchObject({ quantity: 100_000, version: 2, priceVersion: 1, priceFinalPaise: 82400 });
    expect((await f.product(product.id)).version).toBe(1);
    expect(await f.audit(size.id)).toMatchObject([
      { action: 'stock.quantity_changed', userId: f.editor.id, details: { productId: product.id, from: 0, to: 100_000 } },
    ]);
    ok(await setQuantity(f.owner, { sizeId: size.id, expectedVersion: 2, quantity: 0 }));
  });

  it.each([-1, 1.5, 100_001, '3', undefined])('refuses the quantity %j', async (quantity) => {
    const { size } = await counted();
    expect(await setQuantity(f.owner, { sizeId: size.id, expectedVersion: 1, quantity: quantity as number })).toMatchObject({
      reason: 'invalid_quantity',
    });
  });

  it('refuses a stale save, no change, and a size that is not there', async () => {
    const { size } = await counted({ quantity: 2 });
    expect(await setQuantity(f.owner, { sizeId: size.id, expectedVersion: 2, quantity: 3 })).toMatchObject({ reason: 'stale' });
    expect(await setQuantity(f.owner, { sizeId: size.id, expectedVersion: 1, quantity: 2 })).toMatchObject({ reason: 'nothing_changed' });
    expect(await setQuantity(f.owner, { sizeId: NOWHERE, expectedVersion: 1, quantity: 2 })).toMatchObject({ reason: 'not_found' });
    expect(await setQuantity(f.owner, null as never)).toMatchObject({ reason: 'invalid_details' });
  });

  it('refuses a count on a by-piece product', async () => {
    const { size } = await f.withSize();
    expect(await setQuantity(f.owner, { sizeId: size.id, expectedVersion: 1, quantity: 1 })).toMatchObject({ reason: 'wrong_tracking' });
  });

  it.each(roles)('is a stock change, never on an archived product: %s', async (role) => {
    for (const state of ['draft', 'published', 'archived'] as const) {
      const { product, size } = await counted();
      await f.setState(product.id, state);
      const result = await setQuantity(person(role), { sizeId: size.id, expectedVersion: 1, quantity: 4 });
      expect(result.ok, `${role} ${state}`).toBe(role !== 'support' && state !== 'archived');
    }
  });
});

describe('the overall low-stock limit', () => {
  it.each(roles)('is for owner and manager: %s', async (role) => {
    await db.delete(stockSettings);
    const result = await saveLowStockLimit(person(role), { limit: 4 });
    expect(result.ok).toBe(role === 'owner' || role === 'manager');
    expect(await db.select().from(stockSettings)).toEqual(result.ok ? [{ id: 1, lowStockLimit: 4 }] : []);
  });

  it('changes the one row and records it', async () => {
    await db.delete(stockSettings);
    ok(await saveLowStockLimit(f.owner, { limit: 2 }));
    ok(await saveLowStockLimit(f.manager, { limit: 0 }));
    expect(await saveLowStockLimit(f.owner, { limit: 0 })).toMatchObject({ reason: 'nothing_changed' });
    expect(await db.select().from(stockSettings)).toEqual([{ id: 1, lowStockLimit: 0 }]);
    const rows = (await f.audit('1')).filter((row) => row.action === 'stock.settings_saved');
    expect(rows.at(-1)).toMatchObject({ userId: f.manager.id, details: { from: 2, to: 0 } });
  });

  it.each([-1, 1.5, 100_001, '2', null])('refuses %j', async (limit) => {
    expect(await saveLowStockLimit(f.owner, { limit: limit as number })).toMatchObject({ reason: 'invalid_limit' });
  });
});

describe('the waiting-price and low-stock filters on stock saved by these services', () => {
  const ids = async (filter: 'waiting_price' | 'low_stock') =>
    ok(await listProducts(f.owner, { filter })).products.map((product) => product.id);

  it('by count: a size without a price waits, and stock at the limit is low', async () => {
    await f.emptyCatalog();
    const { product, size } = await counted();
    expect(await ids('waiting_price')).toEqual([product.id]);
    expect(await ids('low_stock')).toEqual([product.id]);
    ok(await setQuantity(f.editor, { sizeId: size.id, expectedVersion: 1, quantity: 2 }));
    expect(await ids('low_stock')).toEqual([]);
    ok(await saveLowStockLimit(f.owner, { limit: 2 }));
    expect(await ids('low_stock')).toEqual([product.id]);
  });

  it('by piece: calculator pieces wait, and available pieces run low as they sell', async () => {
    await f.emptyCatalog();
    const waiting = await f.withSize(f.calculator());
    ok(await addPieces(f.editor, { productId: waiting.product.id, expectedVersion: 1, sizeId: waiting.size.id, weights: '10\n11' }));
    const priced = await f.withSize(f.draft(), priceColumns);
    ok(await addPieces(f.editor, { productId: priced.product.id, expectedVersion: 1, sizeId: priced.size.id, count: 2 }));
    expect(await ids('waiting_price')).toEqual([waiting.product.id]);
    // Pieces waiting for a price are not available, so that product is low.
    expect(await ids('low_stock')).toEqual([waiting.product.id]);
    const [piece] = await f.pieces(priced.product.id);
    ok(await movePiece(f.editor, { pieceId: piece!.id, expectedVersion: 1, to: 'sold' }));
    expect((await ids('low_stock')).sort()).toEqual([waiting.product.id, priced.product.id].sort());
  });
});
