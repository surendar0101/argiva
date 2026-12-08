// A Catalog Editor can never change or remove a saved price, directly or indirectly.
// Runs against the throwaway Postgres (pnpm test:integration).
import { catalogPieces, silverCategories, silverRateHistory } from '@argiva/db';
import type { ChargeOverride } from '@argiva/pricing';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogFixtures, db, designLine, ok, priceColumns } from '../../../test/catalog-fixtures';
import { movePiece, updatePiece } from './pieces';
import { suggestPrice, suggestPrices } from './prices';
import { createProduct, updateProduct } from './products';
import { saveSizes } from './stock';

const f = catalogFixtures('guarded');
const extraSilver: string[] = [];
beforeAll(() => f.setUp());
afterEach(() => f.emptyCatalog());
afterAll(async () => {
  await f.emptyCatalog();
  if (extraSilver.length) {
    await db.delete(silverRateHistory).where(inArray(silverRateHistory.categoryId, extraSilver));
    await db.delete(silverCategories).where(inArray(silverCategories.id, extraSilver));
  }
  await f.tearDown();
});

const priced = () => ({ ...priceColumns, pricedBy: f.owner.id, pricedAt: new Date() });
const change: ChargeOverride[] = [{ kind: 'change', id: 'design', value: 100 }];

async function otherSilver() {
  const [row] = await db
    .insert(silverCategories)
    .values({ name: f.next(), ratePaisePerGram: 20000, purity: '92.5', finish: 'plain', lines: [designLine] })
    .returning();
  extraSilver.push(row!.id);
  return row!.id;
}

describe('charges are the Owner’s and Managers’', () => {
  it('keeps the stored charge changes when an editor saves details, whatever is sent', async () => {
    const product = await f.make(f.calculator({ lineOverrides: change }));
    for (const lineOverrides of [[], undefined, [{ kind: 'remove', id: 'design' } as const]]) {
      const version = (await f.product(product.id)).version;
      ok(await updateProduct(f.editor, { ...product, name: `Kada ${f.next()}`, lineOverrides, expectedVersion: version }));
      expect((await f.product(product.id)).lineOverrides).toEqual(change);
    }
    const version = (await f.product(product.id)).version;
    const same = (await f.product(product.id)).name;
    expect(await updateProduct(f.editor, { ...product, name: same, lineOverrides: [], expectedVersion: version })).toMatchObject({
      reason: 'nothing_changed',
    });
  });

  it('ignores charge changes an editor sends with a new product', async () => {
    const made = ok(await createProduct(f.editor, f.calculator({ lineOverrides: change })));
    expect((await f.product(made.id)).lineOverrides).toEqual([]);
  });

  it('lets a Manager change them', async () => {
    const product = await f.make(f.calculator());
    ok(await updateProduct(f.manager, { ...product, lineOverrides: change }));
    expect((await f.product(product.id)).lineOverrides).toEqual(change);
  });

  it('refuses an editor changing the charges of a piece, priced or not', async () => {
    const { product, size } = await f.withSize(f.calculator());
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    expect(await updatePiece(f.editor, { pieceId: piece.id, expectedVersion: 1, lineOverrides: change })).toMatchObject({
      reason: 'charges_locked',
    });
    expect((await f.piece(piece.id)).lineOverrides).toEqual([]);
    ok(await updatePiece(f.manager, { pieceId: piece.id, expectedVersion: 1, lineOverrides: change }));
  });

  it.each([
    ['another silver category', async () => ({ silverCategoryId: await otherSilver() })],
    ['piece rate', () => Promise.resolve({ method: 'piece_rate' as const })],
  ])('refuses an editor changing to %s when that would drop charge changes', async (_name, over) => {
    const product = await f.make(f.calculator({ lineOverrides: change }));
    const changed = await over();
    expect(await updateProduct(f.editor, { ...product, purity: '92.5', finish: 'plain', ...changed })).toMatchObject({
      reason: 'charges_locked',
    });
    expect(await f.product(product.id)).toMatchObject({ silverCategoryId: f.silverId, lineOverrides: change, version: 1 });
  });

  it('refuses an editor changing silver category when a piece has charge changes of its own', async () => {
    const { product, size } = await f.withSize(f.calculator());
    await f.addPiece(product.id, size.id, { lineOverrides: change });
    expect(await updateProduct(f.editor, { ...product, silverCategoryId: await otherSilver() })).toMatchObject({
      reason: 'charges_locked',
    });
  });

  it('lets an editor change silver category when no charge changes exist, leaving saved prices as they are', async () => {
    const { product, size } = await f.withSize(f.calculator({ tracking: 'count' }), { weightCentigrams: 100, ...priced() });
    ok(await updateProduct(f.editor, { ...product, silverCategoryId: await otherSilver() }));
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 82400, priceVersion: 1 });
  });
});

describe('weights and sizes with a saved price', () => {
  it.each(['calculator', 'piece_rate'] as const)('refuses an editor the weight of a priced %s piece', async (method) => {
    const { product, size } = await f.withSize(method === 'calculator' ? f.calculator() : f.draft());
    const piece = await f.addPiece(product.id, size.id, priced());
    expect(await updatePiece(f.editor, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 200 })).toMatchObject({
      reason: 'price_protected',
      message: expect.stringMatching(/saved price.*Owner or a Manager/) as string,
    });
    expect(await f.piece(piece.id)).toMatchObject({ weightCentigrams: 100, priceFinalPaise: 82400 });
    ok(await updatePiece(f.manager, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 200 }));
  });

  it('lets an editor weigh a piece that has no price', async () => {
    const { product, size } = await f.withSize(f.calculator());
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    ok(await updatePiece(f.editor, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 200 }));
  });

  it('refuses an editor the weight, or removal, of a priced size', async () => {
    const made = await f.make(f.calculator({ tracking: 'count', sizeListId: f.listId }));
    const row = await f.addSize(made.id, { sizeValueId: f.size12, weightCentigrams: 100, ...priced() });
    const save = (viewer: typeof f.editor, sizes: { sizeValueId: string; weightCentigrams?: number }[]) =>
      saveSizes(viewer, { productId: made.id, expectedVersion: 1, sizes });
    for (const sizes of [[{ sizeValueId: f.size12, weightCentigrams: 200 }], [{ sizeValueId: f.size12 }]]) {
      expect(await save(f.editor, sizes)).toMatchObject({ reason: 'price_protected', message: expect.stringMatching(/Size 12/) as string });
    }
    expect(await save(f.editor, [{ sizeValueId: f.size14 }])).toMatchObject({ reason: 'price_protected' });
    expect(await f.size(row.id)).toMatchObject({ weightCentigrams: 100, priceFinalPaise: 82400, priceVersion: 1 });
    // Keeping it as it is, and ticking another, is allowed.
    ok(await save(f.editor, [{ sizeValueId: f.size12, weightCentigrams: 100 }, { sizeValueId: f.size14 }]));
    expect(await f.size(row.id)).toMatchObject({ priceFinalPaise: 82400 });
  });

  it('refuses an editor removing a priced size of a piece-rate product', async () => {
    const made = await f.make(f.draft({ tracking: 'count' }));
    const row = await f.addSize(made.id, priced());
    expect(await saveSizes(f.editor, { productId: made.id, expectedVersion: 1, sizes: [] })).toMatchObject({
      reason: 'price_protected',
    });
    expect(await f.size(row.id)).toBeDefined();
    ok(await saveSizes(f.manager, { productId: made.id, expectedVersion: 1, sizes: [] }));
  });
});

describe('other changes an editor may try leave saved prices alone', () => {
  it('refuses tracking, method and size list changes while a price is saved', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }), priced());
    for (const over of [{ tracking: 'piece' as const }, { method: 'calculator' as const, silverCategoryId: f.silverId }]) {
      expect(await updateProduct(f.editor, { ...product, ...over })).toMatchObject({ reason: 'structure_locked' });
    }
    expect(await updateProduct(f.editor, { ...product, sizeListId: f.listId })).toMatchObject({ reason: 'sizes_in_use' });
    expect(await f.size(size.id)).toMatchObject({ priceFinalPaise: 82400, priceVersion: 1 });
  });

  it('keeps a piece price when an editor withdraws it', async () => {
    const { product, size } = await f.withSize(f.draft());
    const piece = await f.addPiece(product.id, size.id, priced());
    ok(await movePiece(f.editor, { pieceId: piece.id, expectedVersion: 1, to: 'withdrawn' }));
    expect(await f.piece(piece.id)).toMatchObject({ priceFinalPaise: 82400, priceVersion: 1 });
  });
});

describe('suggestions for a whole product', () => {
  it('works them out in one transaction, as suggestPrice would for each', async () => {
    const { product, size } = await f.withSize(f.calculator({ lineOverrides: change }));
    const first = await f.addPiece(product.id, size.id, { state: 'waiting_price', weightCentigrams: 500 });
    const second = await f.addPiece(product.id, size.id, { lineOverrides: [{ kind: 'remove', id: 'design' }] });
    const sold = await f.addPiece(product.id, size.id, { state: 'sold' });
    const transaction = vi.fn(db.transaction.bind(db));
    const result = ok(await suggestPrices(f.manager, product.id, { db: { transaction } as unknown as typeof db }));
    expect(transaction).toHaveBeenCalledTimes(1);
    // A calculator product by piece has no size price; a sold piece is not priced.
    expect(Object.keys(result.results).sort()).toEqual([first.id, second.id].sort());
    for (const id of [first.id, second.id]) {
      expect(result.results[id]).toEqual(ok(await suggestPrice(f.manager, { type: 'piece', id })).result);
    }
    expect(sold.id in result.results).toBe(false);
    await db.delete(catalogPieces).where(eq(catalogPieces.productId, product.id));
  });

  it('covers the sizes of a product counted by size', async () => {
    const { product, size } = await f.withSize(f.calculator({ tracking: 'count' }), { weightCentigrams: 1000 });
    const result = ok(await suggestPrices(f.owner, product.id));
    expect(result.results[size.id]).toEqual(ok(await suggestPrice(f.owner, { type: 'size', id: size.id })).result);
  });

  it('is refused to an editor, and gives nothing for piece rate or an archived product', async () => {
    const { product } = await f.withSize(f.calculator({ tracking: 'count' }), { weightCentigrams: 1000 });
    expect(await suggestPrices(f.editor, product.id)).toMatchObject({ reason: 'forbidden' });
    await f.setState(product.id, 'archived');
    expect(ok(await suggestPrices(f.owner, product.id)).results).toEqual({});
    const plain = await f.withSize(f.draft());
    expect(ok(await suggestPrices(f.owner, plain.product.id)).results).toEqual({});
  });
});
