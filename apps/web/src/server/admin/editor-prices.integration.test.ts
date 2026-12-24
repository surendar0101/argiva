// Only the Owner makes a change that clears or removes a saved price, and a Catalog Editor never
// changes one, directly or indirectly.
// Runs against the throwaway Postgres (pnpm test:integration).
import { catalogPieces, changeRequests, silverCategories, silverRateHistory } from '@argiva/db';
import type { ChargeOverride } from '@argiva/pricing';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogFixtures, db, designLine, ok, priceColumns } from '../../../test/catalog-fixtures';
import { listOffers, saveOffer } from './offers';
import { movePiece, updatePiece } from './pieces';
import type { PricingDeps } from './pricing-shared';
import { getProduct } from './product-reads';
import { savePrice, suggestPrice, suggestPrices } from './prices';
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

const ASK_THE_OWNER = 'This has a saved price, so only the Owner can change it. Ask the Owner to make this change.';
const refusedForPrice = { ok: false, reason: 'price_protected', message: ASK_THE_OWNER };
const notOwners = () => [f.manager, f.editor];

/** A priced calculator piece on sale. */
async function pricedPiece(over: Parameters<typeof f.addPiece>[2] = {}) {
  const { product, size } = await f.withSize(f.calculator());
  return { product, size, piece: await f.addPiece(product.id, size.id, { ...priced(), ...over }) };
}

/** A calculator product counted by size, whose size 12 has a price. */
async function pricedSize() {
  const made = await f.make(f.calculator({ tracking: 'count', sizeListId: f.listId }));
  const row = await f.addSize(made.id, { sizeValueId: f.size12, weightCentigrams: 100, ...priced() });
  const save = (viewer: typeof f.editor, sizes: { sizeValueId: string; weightCentigrams?: number }[]) =>
    saveSizes(viewer, { productId: made.id, expectedVersion: 1, sizes });
  return { row, save };
}

describe('only the Owner clears or removes a saved price', () => {
  it.each([
    ['weight', { weightCentigrams: 200 }],
    ['charges', { lineOverrides: change }],
  ])('refuses a Manager and an editor the %s of a priced calculator piece', async (_name, over) => {
    const { piece } = await pricedPiece();
    for (const viewer of notOwners()) {
      expect(await updatePiece(viewer, { pieceId: piece.id, expectedVersion: 1, ...over })).toEqual(refusedForPrice);
    }
    expect(await f.piece(piece.id)).toMatchObject({
      weightCentigrams: 100,
      lineOverrides: [],
      state: 'available',
      priceFinalPaise: 82400,
      priceVersion: 1,
      version: 1,
    });
    ok(await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, ...over }));
    expect(await f.piece(piece.id)).toMatchObject({ priceFinalPaise: null, priceVersion: 2, state: 'waiting_price' });
  });

  it.each(['sold', 'withdrawn'] as const)('protects the price a %s calculator piece keeps', async (state) => {
    const { piece } = await pricedPiece({ state });
    expect(await updatePiece(f.manager, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 200 })).toEqual(refusedForPrice);
    expect(await f.piece(piece.id)).toMatchObject({ weightCentigrams: 100, priceFinalPaise: 82400 });
  });

  it('refuses a Manager and an editor the weight, or removal, of a priced size', async () => {
    const { row, save } = await pricedSize();
    for (const viewer of notOwners()) {
      for (const sizes of [[{ sizeValueId: f.size12, weightCentigrams: 200 }], [{ sizeValueId: f.size12 }], [{ sizeValueId: f.size14 }]]) {
        expect(await save(viewer, sizes)).toEqual(refusedForPrice);
      }
    }
    expect(await f.size(row.id)).toMatchObject({ weightCentigrams: 100, priceFinalPaise: 82400, priceVersion: 1 });
  });

  it('lets the Owner reweigh a priced size, which clears its price', async () => {
    const { row, save } = await pricedSize();
    ok(await save(f.owner, [{ sizeValueId: f.size12, weightCentigrams: 200 }]));
    expect(await f.size(row.id)).toMatchObject({ weightCentigrams: 200, priceFinalPaise: null, priceVersion: 2 });
  });

  it.each(['manager', 'editor'] as const)('lets a %s keep a priced size as it is and tick another', async (who) => {
    const { row, save } = await pricedSize();
    ok(await save(f[who], [{ sizeValueId: f.size12, weightCentigrams: 100 }, { sizeValueId: f.size14 }]));
    expect(await f.size(row.id)).toMatchObject({ priceFinalPaise: 82400 });
  });

  it('refuses a Manager and an editor removing a priced size of a piece-rate product', async () => {
    const made = await f.make(f.draft({ tracking: 'count' }));
    const row = await f.addSize(made.id, priced());
    for (const viewer of notOwners()) {
      expect(await saveSizes(viewer, { productId: made.id, expectedVersion: 1, sizes: [] })).toEqual(refusedForPrice);
    }
    expect(await f.size(row.id)).toBeDefined();
    ok(await saveSizes(f.owner, { productId: made.id, expectedVersion: 1, sizes: [] }));
  });

  it('keeps the price of a piece-rate piece that is reweighed: a Manager may, an editor may not', async () => {
    const { product, size } = await f.withSize(f.draft());
    const piece = await f.addPiece(product.id, size.id, priced());
    expect(await updatePiece(f.editor, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 200 })).toMatchObject({
      reason: 'price_protected',
      message: expect.stringMatching(/saved price.*Owner or a Manager/) as string,
    });
    ok(await updatePiece(f.manager, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 200 }));
    expect(await f.piece(piece.id)).toMatchObject({ weightCentigrams: 200, priceFinalPaise: 82400, priceVersion: 1 });
  });
});

describe('where no price is saved, each role does what it did', () => {
  it.each(['owner', 'manager', 'editor'] as const)('lets a %s weigh an unpriced piece, with a price waiting', async (who) => {
    const { product, size } = await f.withSize(f.calculator());
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    ok(await savePrice(f.manager, { target: { type: 'piece', id: piece.id }, expectedVersion: 1 }));
    ok(await updatePiece(f[who], { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 200 }));
    expect((await f.product(product.id)).state).toBe('draft');
    expect(await f.piece(piece.id)).toMatchObject({ weightCentigrams: 200, priceFinalPaise: null });
  });

  it.each(['owner', 'manager', 'editor'] as const)('lets a %s reweigh and remove an unpriced size', async (who) => {
    const made = await f.make(f.calculator({ tracking: 'count', sizeListId: f.listId }));
    await f.addSize(made.id, { sizeValueId: f.size12, weightCentigrams: 100 });
    const save = (expectedVersion: number, sizes: { sizeValueId: string; weightCentigrams: number }[]) =>
      saveSizes(f[who], { productId: made.id, expectedVersion, sizes });
    const first = ok(await save(1, [{ sizeValueId: f.size12, weightCentigrams: 200 }]));
    ok(await save(first.version, []));
  });

  it('lets a Manager change the charges of an unpriced piece', async () => {
    const { product, size } = await f.withSize(f.calculator());
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    ok(await updatePiece(f.manager, { pieceId: piece.id, expectedVersion: 1, lineOverrides: change }));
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

/** The tables a read selects from, in a transaction or not, to show which queries ran. */
function watched() {
  const tables: unknown[] = [];
  const spy = (tx: object) =>
    new Proxy(tx, {
      get(target, property) {
        const value: unknown = Reflect.get(target, property, target);
        if (typeof value !== 'function') return value;
        if (property !== 'select') return value.bind(target) as unknown;
        return (...args: unknown[]) => {
          const builder = value.apply(target, args) as { from: (table: unknown) => unknown };
          const from = builder.from.bind(builder);
          builder.from = (table) => {
            tables.push(table);
            return from(table);
          };
          return builder;
        };
      },
    });
  const transaction = (work: (tx: object) => Promise<unknown>) => db.transaction((tx) => work(spy(tx)));
  // Reads for pages ask the database directly, so that is watched too.
  const watchedDb = spy(db) as typeof db;
  const select = (...args: Parameters<typeof db.select>) => watchedDb.select(...args);
  return { tables, deps: { db: { transaction, select } as unknown as typeof db } satisfies PricingDeps };
}

describe('waiting prices and offers are not sent to an editor', () => {
  /** A priced size and a piece, each with a Manager’s waiting price, and a waiting offer on the product. */
  async function waiting() {
    const { product, size } = await f.withSize(f.draft(), priced());
    const piece = await f.addPiece(product.id, size.id, priced());
    ok(await savePrice(f.manager, { target: { type: 'size', id: size.id }, expectedVersion: 1, typedPricePaise: 90000 }));
    ok(await savePrice(f.manager, { target: { type: 'piece', id: piece.id }, expectedVersion: 1, typedPricePaise: 95000 }));
    const offer = { percentBasisPoints: 1000, startsOn: null, endsOn: null };
    ok(await saveOffer(f.manager, { target: { type: 'product', id: product.id }, expectedVersion: 0, offer }));
    return product;
  }

  it('does not give an editor the waiting prices of a product', async () => {
    const product = await waiting();
    expect(ok(await getProduct(f.editor, product.id)).product.pendingPriceRequests).toEqual([]);
    expect(ok(await getProduct(f.manager, product.id)).product.pendingPriceRequests).toHaveLength(2);
    expect(ok(await getProduct(f.owner, product.id)).product.pendingPriceRequests).toHaveLength(2);
  });

  it('does not give an editor the waiting offers', async () => {
    const product = await waiting();
    expect(ok(await listOffers(f.editor, product.id)).waiting).toEqual({});
    expect(Object.keys(ok(await listOffers(f.manager, product.id)).waiting)).toEqual([product.id]);
    expect(Object.keys(ok(await listOffers(f.owner, product.id)).waiting)).toEqual([product.id]);
  });

  it('goes by the role in the database, not the one passed in', async () => {
    const product = await waiting();
    const pretender = { ...f.editor, role: 'owner' as const };
    expect(ok(await getProduct(pretender, product.id)).product.pendingPriceRequests).toEqual([]);
    expect(ok(await listOffers(pretender, product.id)).waiting).toEqual({});
  });

  it('does not run the query for waiting requests at all for an editor', async () => {
    const product = await waiting();
    for (const read of [getProduct, listOffers]) {
      const editor = watched();
      ok(await read(f.editor, product.id, editor.deps));
      expect(editor.tables).not.toContain(changeRequests);
      const manager = watched();
      ok(await read(f.manager, product.id, manager.deps));
      expect(manager.tables).toContain(changeRequests);
    }
  });
});
