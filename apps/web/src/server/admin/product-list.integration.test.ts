// The paged product list, its chip counts and find by code (product-list.ts). Runs against the
// throwaway Postgres (pnpm test:integration).
import * as schema from '@argiva/db';
import {
  catalogOffers,
  catalogPhotos,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  categories,
  changeRequests,
  stockSettings,
} from '@argiva/db';
import {
  activeOffer,
  hasLowStock,
  indiaDate,
  isWaitingForPrice,
  offerFromColumns,
  type PieceState,
  type PricingMethod,
  type ProductState,
  type Tracking,
} from '@argiva/domain';
import { desc, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogFixtures, db, ok, priceColumns, savedPrice } from '../../../test/catalog-fixtures';
import { countTrips } from '../../../test/count-trips';
import { integrationDatabaseUrl } from '../../../test/integration-database';
import type { Viewer } from '../auth/guard';
import { decideRequest } from './change-requests';
import { countProducts, findPiece, listProductPage, type ListChip, type ListQuery, type ListRow, type ListSort } from './product-list';
import type { PricingDeps } from './pricing-shared';
import { savePrice } from './prices';

const f = catalogFixtures('list');
beforeAll(() => f.setUp());
beforeEach(() => f.emptyCatalog());
afterAll(() => f.tearDown());

const NOW = new Date('2026-12-24T06:00:00Z');
const TODAY = indiaDate(NOW);
const deps: PricingDeps = { db, now: () => NOW };
const query = (over: Partial<ListQuery> = {}): ListQuery => ({
  chip: 'all',
  sort: 'changed',
  categoryIds: [],
  silver: [],
  noPhoto: false,
  ...over,
});
const page = async (over: Partial<ListQuery> = {}, viewer: Viewer = f.owner) => ok(await listProductPage(viewer, query(over), deps));
const counts = async (over: Partial<ListQuery> = {}, viewer: Viewer = f.owner) => ok(await countProducts(viewer, query(over), deps)).counts;

async function allPages(over: Partial<ListQuery> = {}, viewer: Viewer = f.owner) {
  const pages: ListRow[][] = [];
  let after: string | undefined;
  do {
    const one = await page({ ...over, ...(after ? { after } : {}) }, viewer);
    pages.push(one.rows);
    after = one.next ?? undefined;
  } while (after && pages.length < 20);
  return pages;
}
const rowsOf = async (over: Partial<ListQuery> = {}, viewer: Viewer = f.owner) => (await allPages(over, viewer)).flat();
const names = (rows: ListRow[]) => rows.map((row) => row.name);
const codes = (rows: ListRow[]) => rows.map((row) => row.code);

type ProductInsert = typeof catalogProducts.$inferInsert;
let serial = 0;
/** One product row straight into the database. */
async function add(over: Partial<ProductInsert> = {}) {
  serial += 1;
  const calculator = over.method === 'calculator';
  const [row] = await db
    .insert(catalogProducts)
    .values({
      code: `P-${serial}`,
      name: `Product ${serial}`,
      categoryId: f.categoryId,
      tracking: 'count',
      method: 'piece_rate',
      ...(calculator ? { silverCategoryId: f.silverId } : { purity: '92.5', finish: 'plain' }),
      ...over,
    })
    .returning();
  return row!;
}
const priced = (finalPaise: number) => ({
  ...priceColumns,
  priceBeforeGstPaise: finalPaise - 100,
  priceFinalPaise: finalPaise,
});
const ALL_DATES = { startsOn: null, endsOn: null };

describe('paging', () => {
  /** 120 products in which every sort has many equal values and some have no price. */
  async function seed() {
    const rows = Array.from({ length: 120 }, (_, i) => ({
      code: `PG-${String(i).padStart(3, '0')}`,
      name: `Ring ${i % 7}`,
      categoryId: f.categoryId,
      tracking: 'count' as const,
      method: 'piece_rate' as const,
      purity: '92.5' as const,
      finish: 'plain' as const,
    }));
    const made = await db.insert(catalogProducts).values(rows).returning({ id: catalogProducts.id });
    // Three per millisecond, a microsecond apart, and each microsecond shared by two rows: a cursor
    // that loses microseconds would skip or repeat rows here.
    for (const [i, { id }] of made.entries()) {
      await db.execute(sql`update ${catalogProducts}
        set updated_at = timestamptz '2026-01-01 00:00:00Z' + ${Math.floor(i / 6)} * interval '1 millisecond' + ${Math.floor((i % 6) / 2)} * interval '1 microsecond'
        where id = ${id}`);
    }
    await db.insert(catalogProductSizes).values(
      made.map(({ id }, i) => ({ productId: id, quantity: i % 4, ...(i % 3 === 0 ? {} : priced(10000 + (i % 5) * 100)) })),
    );
    return made.map((row) => row.id);
  }

  it.each(['changed', 'name', 'price', 'stock'] as ListSort[])('gives 120 products in pages of 50, 50 and 20, sorted by %s', async (sort) => {
    const ids = await seed();
    const pages = await allPages({ sort });
    expect(pages.map((one) => one.length)).toEqual([50, 50, 20]);
    const rows = pages.flat();
    expect(rows.map((row) => row.id).sort()).toEqual([...ids].sort());
    expect((await page({ sort })).total).toBe(120);

    if (sort === 'changed') {
      const stored = await db
        .select({ id: catalogProducts.id })
        .from(catalogProducts)
        .orderBy(desc(catalogProducts.updatedAt), desc(catalogProducts.id));
      expect(rows.map((row) => row.id)).toEqual(stored.map((row) => row.id));
    }
    const sortedBy = (value: (row: ListRow) => number) => expect(rows.map(value)).toEqual([...rows.map(value)].sort((a, b) => a - b));
    if (sort === 'name') sortedBy((row) => Number(row.name.slice(5)));
    if (sort === 'price') {
      sortedBy((row) => row.price?.fromPaise ?? Number.MAX_SAFE_INTEGER);
      expect(rows.slice(-40).every((row) => row.price === null)).toBe(true);
    }
    if (sort === 'stock') sortedBy((row) => row.stock.count);
  });

  it('does not repeat or skip rows when products change between pages', async () => {
    const ids = await seed();
    const first = await page();
    const given = first.rows.map((row) => row.id);
    const notYet = ids.filter((id) => !given.includes(id));
    // One already given and one still to come change, and move to the top of the list.
    for (const id of [given[3]!, notYet[0]!]) {
      await db.update(catalogProducts).set({ updatedAt: new Date() }).where(eq(catalogProducts.id, id));
    }
    const second = await page({ after: first.next! });
    const third = await page({ after: second.next! });
    const later = [...second.rows, ...third.rows].map((row) => row.id);
    expect(later.filter((id) => given.includes(id))).toEqual([]);
    expect(new Set(later).size).toBe(later.length);
    // Every row that did not move is still there.
    expect([...later].sort()).toEqual(notYet.slice(1).sort());
  });

  it('starts again from the first page for a changed or made-up cursor, or one from another search', async () => {
    await seed();
    const first = await page();
    const next = first.next!;
    const [body, mark] = next.split('.');
    const forged = Buffer.from(JSON.stringify([null, '2020-01-01 00:00:00+00', f.categoryId])).toString('base64url');
    const broken = [`${body}x.${mark}`, `${forged}.${mark}`, forged, 'rubbish', '', 'a.b.c', 'x'.repeat(5000), 42 as unknown as string];
    for (const after of broken) {
      expect((await page({ after })).rows.map((row) => row.id)).toEqual(first.rows.map((row) => row.id));
    }
    const byName = await page({ sort: 'name' });
    expect((await page({ sort: 'name', after: next })).rows.map((row) => row.id)).toEqual(byName.rows.map((row) => row.id));
  });
});

describe('search', () => {
  it('puts an exact code first, then codes that start with it, then names', async () => {
    await add({ code: 'ANK-10', name: 'Zed' });
    await add({ code: 'ZZ-1', name: 'Like ank-1 but in the name' });
    await add({ code: 'ANK-1', name: 'Zed too' });
    await add({ code: 'ANK-100', name: 'Also' });
    await add({ code: 'BANK-1', name: 'Inside the code' });
    await add({ code: 'ZZ-2', name: 'Nothing' });
    expect(codes(await rowsOf({ q: ' ank-1 ', sort: 'name' }))).toEqual(['ANK-1', 'ANK-100', 'ANK-10', 'BANK-1', 'ZZ-1']);
  });

  it('pages a ranked search without losing rows', async () => {
    await add({ code: 'ZZ-1', name: 'kk exact in name' });
    await db.insert(catalogProducts).values(
      Array.from({ length: 60 }, (_, i) => ({
        code: i < 30 ? `KK-${i}` : `Y-${i}`,
        name: i < 30 ? 'Same' : 'Has kk inside',
        categoryId: f.categoryId,
        tracking: 'count' as const,
        method: 'piece_rate' as const,
        purity: '92.5' as const,
        finish: 'plain' as const,
      })),
    );
    for (const sort of ['changed', 'name', 'price', 'stock'] as ListSort[]) {
      const rows = await rowsOf({ q: 'kk', sort });
      expect(new Set(rows.map((row) => row.id)).size).toBe(61);
      expect(rows.slice(0, 30).every((row) => row.code.startsWith('KK-'))).toBe(true);
    }
  });

  it('matches %, _ and \\ only as themselves', async () => {
    await add({ name: '100% silver' });
    await add({ name: '100 silver' });
    await add({ name: 'a_b' });
    await add({ name: 'axb' });
    await add({ name: 'back\\slash' });
    await add({ name: 'backslash' });
    expect(names(await rowsOf({ q: '0%' }))).toEqual(['100% silver']);
    expect(names(await rowsOf({ q: 'a_b' }))).toEqual(['a_b']);
    expect(names(await rowsOf({ q: 'k\\s' }))).toEqual(['back\\slash']);
  });

  it('finds a product by a piece code', async () => {
    const kada = await add({ code: 'KADA', name: 'Bangle', tracking: 'piece' });
    const size = await f.addSize(kada.id);
    const piece = await f.addPiece(kada.id, size.id, { code: 'KADA-3' });
    await add({ code: 'ZZ', name: 'Other' });
    expect(codes(await rowsOf({ q: 'kada-3' }))).toEqual(['KADA']);
    expect(ok(await findPiece(f.editor, ' kada-3 ', deps)).found).toEqual({ productId: kada.id, pieceId: piece.id, archived: false });
    expect(ok(await findPiece(f.editor, 'kada', deps)).found).toEqual({ productId: kada.id, pieceId: null, archived: false });
    for (const unknown of ['KADA-4', 'KAD', '%', '', 'x'.repeat(500)]) {
      expect(ok(await findPiece(f.owner, unknown, deps)).found).toBeNull();
    }
  });

  it('shows archived products only under their chip, and names an archived match', async () => {
    const gone = await add({ code: 'OLD-1', name: 'Old anklet', state: 'archived' });
    await add({ code: 'NEW-1', name: 'New anklet' });
    for (const chip of ['all', 'draft', 'live', 'needs_price', 'low_stock', 'on_offer', 'waiting'] as ListChip[]) {
      expect(codes(await rowsOf({ chip }))).not.toContain('OLD-1');
    }
    expect(codes(await rowsOf({ chip: 'archived' }))).toEqual(['OLD-1']);
    expect(await counts({ q: 'old-1' })).toMatchObject({ all: 0, archived: 1 });
    expect(ok(await findPiece(f.owner, 'OLD-1', deps)).found).toEqual({ productId: gone.id, pieceId: null, archived: true });
  });

  it('refuses a search that is too long or holds control characters, and people without the right', async () => {
    expect(await listProductPage(f.owner, query({ q: 'x'.repeat(81) }), deps)).toMatchObject({ reason: 'invalid_details' });
    expect(await listProductPage(f.owner, query({ q: 'a\u0000b' }), deps)).toMatchObject({ reason: 'invalid_details' });
    expect(await listProductPage(f.support, query(), deps)).toMatchObject({ reason: 'forbidden' });
    expect(await countProducts(f.support, query(), deps)).toMatchObject({ reason: 'forbidden' });
    expect(await findPiece(f.support, 'P-1', deps)).toMatchObject({ reason: 'forbidden' });
  });
});

describe('filters', () => {
  it('narrows by category, silver, price method and photo, together with a search', async () => {
    const mine = await add({ name: 'Plain ring' });
    const calc = await add({ name: 'Kada ring', method: 'calculator' });
    const rose = await add({ name: 'Rose ring', finish: 'rose_gold' });
    await db.insert(catalogPhotos).values({
      productId: mine.id,
      position: 0,
      keyPrefix: `photos/${mine.id}/a`,
      width: 800,
      height: 600,
      alt: 'Ring',
      createdBy: f.owner.id,
    });
    const found = async (over: Partial<ListQuery>) => codes(await rowsOf({ sort: 'name', ...over }));
    // The calculator product's silver is its silver category's, not its own empty columns.
    expect(await found({ silver: [{ purity: '80', finish: 'oxidised' }] })).toEqual([calc.code]);
    expect(await found({ silver: [{ purity: '92.5', finish: 'plain' }, { purity: '92.5', finish: 'rose_gold' }] })).toEqual([mine.code, rose.code]);
    expect(await found({ method: 'calculator' })).toEqual([calc.code]);
    expect(await found({ noPhoto: true })).toEqual([calc.code, rose.code]);
    expect(await found({ categoryIds: [f.categoryId] })).toHaveLength(3);
    expect(await found({ categoryIds: [crypto.randomUUID()] })).toEqual([]);
    expect(await found({ q: 'ring', noPhoto: true, method: 'piece_rate' })).toEqual([rose.code]);
    expect(await counts({ noPhoto: true })).toMatchObject({ all: 2, draft: 2 });
    const shown = (await rowsOf()).find((row) => row.id === mine.id)!;
    expect(shown.photo).toMatchObject({ alt: 'Ring', src: `/admin/photo-files/photos/${mine.id}/a/400.webp`, width: 400, height: 300 });
    expect(shown.categoryName).toMatch(/^list-/);
  });
});

/**
 * Products of every tracking, method and state, in each of the situations the three rules turn on.
 * What the chips and rows say is compared with the domain functions applied to the stored rows.
 */
async function everyKind() {
  await db.insert(stockSettings).values({ id: 1, lowStockLimit: 2 });
  const running = { percentBasisPoints: 500, ...ALL_DATES };
  type Scenario = {
    limit?: number;
    sizes: { quantity: number; price: number | null; offer?: Partial<typeof catalogOffers.$inferInsert> }[];
    pieces?: { state: PieceState; price: number | null; offer?: Partial<typeof catalogOffers.$inferInsert> }[];
    offer?: Partial<typeof catalogOffers.$inferInsert>;
  };
  const scenarios: Scenario[] = [
    { sizes: [] },
    { sizes: [{ quantity: 0, price: null }] },
    { sizes: [{ quantity: 2, price: 20000 }, { quantity: 9, price: 30000 }] },
    { sizes: [{ quantity: 3, price: 20000 }], offer: running },
    { limit: 5, sizes: [{ quantity: 4, price: 20000 }], offer: { ...running, endsOn: '2026-12-23' } },
    { limit: 0, sizes: [{ quantity: 1, price: 20000 }], offer: { ...running, startsOn: '2026-12-25' } },
    { sizes: [{ quantity: 9, price: null }], offer: running },
    { sizes: [{ quantity: 9, price: 20000, offer: { priceBeforeGstPaise: 90000, ...ALL_DATES } }], offer: running },
    { sizes: [{ quantity: 9, price: 20000, offer: { priceBeforeGstPaise: 100, ...ALL_DATES } }] },
    { sizes: [{ quantity: 9, price: 20000 }], offer: { percentBasisPoints: null, ...ALL_DATES } },
    { sizes: [{ quantity: 9, price: null }], pieces: [{ state: 'waiting_price', price: null }], offer: running },
    { sizes: [{ quantity: 9, price: 20000 }], pieces: [{ state: 'sold', price: 20000 }, { state: 'withdrawn', price: 20000 }], offer: running },
    { sizes: [{ quantity: 9, price: 20000 }], pieces: [{ state: 'available', price: 20000 }, { state: 'waiting_price', price: null }] },
    { limit: 1, sizes: [{ quantity: 9, price: 20000 }], pieces: [{ state: 'available', price: 20000 }, { state: 'available', price: 30000 }], offer: running },
    {
      sizes: [{ quantity: 9, price: null, offer: { priceBeforeGstPaise: 100, ...ALL_DATES } }],
      pieces: [{ state: 'available', price: 20000 }, { state: 'available', price: 30000 }, { state: 'available', price: 40000 }],
    },
    {
      sizes: [{ quantity: 9, price: 20000 }],
      pieces: [{ state: 'available', price: 20000, offer: { priceBeforeGstPaise: 100, ...ALL_DATES } }],
    },
  ];
  for (const tracking of ['count', 'piece'] as Tracking[]) {
    for (const method of ['piece_rate', 'calculator'] as PricingMethod[]) {
      for (const state of ['draft', 'published', 'archived'] as ProductState[]) {
        for (const scenario of scenarios) {
          const product = await add({ tracking, method, state, lowStockLimit: scenario.limit ?? null });
          if (scenario.offer) await db.insert(catalogOffers).values({ productId: product.id, ...scenario.offer });
          const labels = scenario.sizes.map((_, i) => [`${i}`, false] as [string, boolean]);
          const values = labels.length ? (await f.addList(labels)).values : [];
          const sizeIds: string[] = [];
          for (const [i, one] of scenario.sizes.entries()) {
            const size = await f.addSize(product.id, {
              sizeValueId: values[i]!,
              quantity: one.quantity,
              ...(one.price === null ? {} : priced(one.price)),
            });
            sizeIds.push(size.id);
            if (one.offer) await db.insert(catalogOffers).values({ sizeId: size.id, ...one.offer });
          }
          for (const one of scenario.pieces ?? []) {
            const piece = await f.addPiece(product.id, sizeIds[0]!, { state: one.state, ...(one.price === null ? {} : priced(one.price)) });
            if (one.offer) await db.insert(catalogOffers).values({ pieceId: piece.id, ...one.offer });
          }
        }
      }
    }
  }
}

/** What the domain says of every stored product. */
async function expected() {
  const products = await db.select().from(catalogProducts);
  const sizes = await db.select().from(catalogProductSizes);
  const pieces = await db.select().from(catalogPieces);
  const offers = await db.select().from(catalogOffers);
  const offerOf = (key: 'productId' | 'sizeId' | 'pieceId', id: string) => {
    const row = offers.find((one) => one[key] === id);
    return row ? offerFromColumns(row) : null;
  };
  return new Map(
    products.map((product) => {
      const ownSizes = sizes.filter((size) => size.productId === product.id);
      const ownPieces = pieces.filter((piece) => piece.productId === product.id);
      const items =
        product.tracking === 'piece'
          ? ownPieces
              .filter((piece) => piece.state === 'waiting_price' || piece.state === 'available')
              .map((piece) => ({ item: piece, sizeId: piece.sizeId, piece: offerOf('pieceId', piece.id) }))
          : ownSizes.map((size) => ({ item: size, sizeId: size.id, piece: null }));
      const onOffer = items.some(({ item, sizeId, piece }) => {
        const saved = item.priceInput === null ? null : { ...savedPrice, beforeGstPaise: item.priceBeforeGstPaise!, finalPaise: item.priceFinalPaise! };
        const active = activeOffer(saved, { product: offerOf('productId', product.id), size: offerOf('sizeId', sizeId), piece }, TODAY);
        return active !== null && !('ignored' in active);
      });
      return [
        product.id,
        {
          archived: product.state === 'archived',
          state: product.state,
          low: hasLowStock({
            state: product.state,
            tracking: product.tracking,
            limit: product.lowStockLimit ?? 2,
            quantities: ownSizes.map((size) => size.quantity),
            pieceStates: ownPieces.map((piece) => piece.state),
          }),
          needsPrice: isWaitingForPrice(
            product.tracking,
            ownSizes.map((size) => size.priceInput !== null),
            ownPieces.map((piece) => piece.state),
          ),
          onOffer: product.state !== 'archived' && onOffer,
        },
      ] as const;
    }),
  );
}

describe('the rules in the database and in the domain', () => {
  it('agree for low stock, needs price and on offer, for every tracking, method and state, and each count equals its rows', async () => {
    await everyKind();
    const truth = await expected();
    const ids = (test: (one: NonNullable<ReturnType<typeof truth.get>>) => boolean) =>
      [...truth].filter(([, one]) => test(one)).map(([id]) => id).sort();
    const wanted: Partial<Record<ListChip, string[]>> = {
      all: ids((one) => !one.archived),
      draft: ids((one) => one.state === 'draft'),
      live: ids((one) => one.state === 'published'),
      archived: ids((one) => one.archived),
      low_stock: ids((one) => one.low),
      needs_price: ids((one) => !one.archived && one.needsPrice),
      on_offer: ids((one) => one.onOffer),
      waiting: [],
    };
    const counted = await counts();
    for (const [chip, list] of Object.entries(wanted) as [ListChip, string[]][]) {
      const rows = await rowsOf({ chip });
      expect(rows.map((row) => row.id).sort(), chip).toEqual(list);
      expect(counted[chip], chip).toBe(list.length);
      expect((await page({ chip })).total, chip).toBe(list.length);
    }
    for (const chip of ['low_stock', 'needs_price', 'on_offer'] as const) expect(wanted[chip]!.length).toBeGreaterThan(10);
    for (const row of [...(await rowsOf()), ...(await rowsOf({ chip: 'archived' }))]) {
      const one = truth.get(row.id)!;
      expect([row.stock.low, row.needsPrice, row.offer?.running === true]).toEqual([one.low, one.needsPrice, one.onOffer]);
    }
    // The database's price and stock sorts use the same items as the rows show.
    const byPrice = (await rowsOf({ sort: 'price' })).map((row) => row.price?.fromPaise ?? Number.MAX_SAFE_INTEGER);
    expect(byPrice).toEqual([...byPrice].sort((a, b) => a - b));
    const byStock = (await rowsOf({ sort: 'stock' })).map((row) => row.stock.count);
    expect(byStock).toEqual([...byStock].sort((a, b) => a - b));
  });
});

describe('what a row says', () => {
  it('gives the price range, the offer, the stock and what is missing', async () => {
    const product = await add({ updatedBy: f.manager.id });
    const list = await f.addList([['1', false], ['2', false]]);
    await f.addSize(product.id, { sizeValueId: list.values[0]!, quantity: 6, ...priced(20000) });
    await f.addSize(product.id, { sizeValueId: list.values[1]!, quantity: 1, ...priced(30000) });
    await db.insert(catalogOffers).values({ productId: product.id, percentBasisPoints: 1000, startsOn: null, endsOn: '2026-12-31' });
    const [row] = (await page()).rows;
    expect(row).toMatchObject({
      price: { fromPaise: 20000, toPaise: 30000 },
      offer: { percentBasisPoints: 1000, startsOn: null, endsOn: '2026-12-31', running: true },
      stock: { count: 7, pieces: false, low: true },
      missing: ['photo', 'description', 'care'],
      state: 'draft',
      waitingPaise: null,
      waitingMine: false,
      sentBack: false,
      changedBy: f.manager.name,
      photo: null,
    });
    expect(row!.offer!.fromPaise).toBeLessThan(20000);
    expect(row!.offer!.toPaise).toBeLessThan(30000);
    expect(row!.changedAt).toEqual(product.updatedAt);
  });

  it('shows an upcoming offer as not running, and leaves it off the chip', async () => {
    const product = await add();
    await f.addSize(product.id, { quantity: 9, ...priced(20000) });
    await db.insert(catalogOffers).values({ productId: product.id, percentBasisPoints: 1000, startsOn: '2026-12-25', endsOn: null });
    const [row] = (await page()).rows;
    expect(row!.offer).toMatchObject({ percentBasisPoints: 1000, startsOn: '2026-12-25', running: false });
    expect(await rowsOf({ chip: 'on_offer' })).toEqual([]);
  });

  it('counts available pieces, and gives no price or offer where there is none', async () => {
    const product = await add({ tracking: 'piece' });
    const size = await f.addSize(product.id);
    await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    const [row] = (await page()).rows;
    expect(row).toMatchObject({ price: null, offer: null, stock: { count: 0, pieces: true, low: true }, needsPrice: true, changedBy: null });
  });
});

describe('waiting prices and roles', () => {
  async function asked() {
    const product = await add({ state: 'published' });
    const size = await f.addSize(product.id, { quantity: 9, weightCentigrams: 100 });
    ok(await savePrice(f.owner, { target: { type: 'size', id: size.id }, expectedVersion: 1, typedPricePaise: 10000 }));
    const request = await savePrice(f.manager, { target: { type: 'size', id: size.id }, expectedVersion: 2, typedPricePaise: 20000 });
    if (!request.ok || request.status !== 'requested') throw new Error('not requested');
    const other = await add({ name: 'Quiet' });
    return { product, size, other, requestId: request.requestId };
  }
  const rowFor = async (id: string, viewer: Viewer) => (await rowsOf({}, viewer)).find((row) => row.id === id)!;

  it('shows the Owner and a Manager the price that waits, and the waiting chip', async () => {
    const { product } = await asked();
    for (const viewer of [f.owner, f.manager]) {
      const row = await rowFor(product.id, viewer);
      expect(row.waitingPaise).toBeGreaterThanOrEqual(20000);
      expect(row.price!.fromPaise).toBeLessThan(row.waitingPaise!);
      expect(row.sentBack).toBe(false);
      expect(row.waitingMine).toBe(viewer === f.manager);
      expect((await rowsOf({ chip: 'waiting' }, viewer)).map((one) => one.id)).toEqual([product.id]);
      expect((await counts({}, viewer)).waiting).toBe(1);
    }
  });

  it('says a waiting price is the viewer’s own only to the person who asked', async () => {
    const { product, other } = await asked();
    const second = await f.addPerson('manager');
    expect((await rowFor(product.id, f.manager)).waitingMine).toBe(true);
    for (const viewer of [f.owner, second, f.editor]) expect((await rowFor(product.id, viewer)).waitingMine).toBe(false);
    expect((await rowFor(other.id, f.manager)).waitingMine).toBe(false);
  });

  it('gives an Editor no waiting price, nothing sent back, no waiting count, and the plain list for that chip', async () => {
    const { product, other, requestId } = await asked();
    for (const rejected of [false, true]) {
      if (rejected) ok(await decideRequest(f.owner, requestId, 'reject'));
      const chip = await page({ chip: 'waiting' }, f.editor);
      expect(chip.rows.map((row) => row.id).sort()).toEqual([product.id, other.id].sort());
      expect(chip.total).toBe(2);
      for (const row of chip.rows) expect(row).toMatchObject({ waitingPaise: null, waitingMine: false, sentBack: false });
      const counted = await counts({}, f.editor);
      expect(counted).not.toHaveProperty('waiting');
      expect(counted.all).toBe(2);
      // The role stored in the database decides, whatever the caller says.
      const claimed = { ...f.editor, role: 'owner' as const };
      expect((await rowFor(product.id, claimed)).waitingPaise).toBeNull();
      expect(await counts({}, claimed)).not.toHaveProperty('waiting');
    }
  });

  it('marks as sent back only the Manager’s own latest rejected request, until the price is saved', async () => {
    const { product, size, requestId } = await asked();
    ok(await decideRequest(f.owner, requestId, 'reject'));
    const second = await f.addPerson('manager');
    expect((await rowFor(product.id, f.manager)).sentBack).toBe(true);
    expect((await rowFor(product.id, second)).sentBack).toBe(false);
    expect((await rowFor(product.id, f.owner)).sentBack).toBe(false);
    expect((await rowFor(product.id, f.manager)).waitingPaise).toBeNull();
    expect(await rowsOf({ chip: 'waiting' }, f.manager)).toEqual([]);
    ok(await savePrice(f.owner, { target: { type: 'size', id: size.id }, expectedVersion: 2, typedPricePaise: 15000 }));
    expect((await rowFor(product.id, f.manager)).sentBack).toBe(false);
  });

  it('is no longer sent back once the Manager asks again', async () => {
    const { product, size, requestId } = await asked();
    ok(await decideRequest(f.owner, requestId, 'reject'));
    ok(await savePrice(f.manager, { target: { type: 'size', id: size.id }, expectedVersion: 2, typedPricePaise: 18000 }));
    const row = await rowFor(product.id, f.manager);
    expect(row.sentBack).toBe(false);
    expect(row.waitingPaise).toBeGreaterThanOrEqual(18000);
  });

  it('shows the lowest price when several wait, and keeps a piece’s request', async () => {
    const product = await add({ tracking: 'piece' });
    const size = await f.addSize(product.id);
    for (const finalPaise of [50000, 40000]) {
      const piece = await f.addPiece(product.id, size.id);
      await db.insert(changeRequests).values({
        targetType: 'piece_price',
        targetId: piece.id,
        baseVersion: 1,
        after: { price: { ...savedPrice, finalPaise } },
        requestedBy: f.manager.id,
      });
    }
    expect((await rowFor(product.id, f.owner)).waitingPaise).toBe(40000);
    expect((await counts()).waiting).toBe(1);
  });
});

describe('a category with an id as the seed gives it', () => {
  // Not a version-4 uuid, like the categories in packages/db/src/seed.ts.
  const SEEDED = '10000000-0000-0000-0000-0000000000f1';
  it('filters the list and the counts', async () => {
    await db.insert(categories).values({ id: SEEDED, name: 'list-seeded', slug: 'list-seeded' });
    try {
      const mine = await add({ categoryId: SEEDED });
      await add();
      expect(codes(await rowsOf({ categoryIds: [SEEDED] }))).toEqual([mine.code]);
      expect(await counts({ categoryIds: [SEEDED] })).toMatchObject({ all: 1, draft: 1 });
    } finally {
      await f.emptyCatalog();
      await db.delete(categories).where(eq(categories.id, SEEDED));
    }
  });
});

describe('a code that means two things', () => {
  async function pieceOf(code: string, state: ProductState) {
    const product = await add({ tracking: 'piece', state });
    const size = await f.addSize(product.id);
    const piece = await f.addPiece(product.id, size.id, { code });
    return { product, piece };
  }

  it('finds the live product rather than the archived product’s piece', async () => {
    await pieceOf('DUP-1', 'archived');
    const live = await add({ code: 'dup-1' });
    expect(ok(await findPiece(f.owner, 'DUP-1', deps)).found).toEqual({ productId: live.id, pieceId: null, archived: false });
  });

  it('finds a live piece rather than an archived product', async () => {
    await add({ code: 'DUP-2', state: 'archived' });
    const { product, piece } = await pieceOf('DUP-2', 'published');
    expect(ok(await findPiece(f.owner, 'DUP-2', deps)).found).toEqual({ productId: product.id, pieceId: piece.id, archived: false });
  });

  it.each(['published', 'archived'] as ProductState[])('finds the piece before the product when both are %s', async (state) => {
    await add({ code: 'DUP-3', state });
    const { product, piece } = await pieceOf('DUP-3', state);
    expect(ok(await findPiece(f.owner, 'DUP-3', deps)).found).toEqual({
      productId: product.id,
      pieceId: piece.id,
      archived: state === 'archived',
    });
  });
});

describe('what was sent back and what waits', () => {
  const rowFor = async (id: string, viewer: Viewer) => (await rowsOf({}, viewer)).find((row) => row.id === id)!;

  it('forgets a price sent back for a piece that was sold or withdrawn', async () => {
    const product = await add({ tracking: 'piece' });
    const size = await f.addSize(product.id);
    const piece = await f.addPiece(product.id, size.id);
    await db.insert(changeRequests).values({
      targetType: 'piece_price',
      targetId: piece.id,
      baseVersion: 1,
      after: { price: savedPrice },
      requestedBy: f.manager.id,
      status: 'rejected',
      decidedAt: new Date(),
    });
    for (const [state, sentBack] of [['available', true], ['waiting_price', true], ['sold', false], ['withdrawn', false]] as const) {
      await db.update(catalogPieces).set({ state }).where(eq(catalogPieces.id, piece.id));
      expect((await rowFor(product.id, f.manager)).sentBack, state).toBe(sentBack);
    }
  });

  it('marks as waiting exactly the rows of the waiting chip, for every tracking and state', async () => {
    await everyKind();
    const products = await db.select().from(catalogProducts).orderBy(catalogProducts.code);
    const sizes = await db.select().from(catalogProductSizes);
    const pieces = await db.select().from(catalogPieces);
    const wanted: string[] = [];
    let asked = 0;
    for (const [i, product] of products.entries()) {
      const size = sizes.find((one) => one.productId === product.id);
      const ownPieces = pieces.filter((one) => one.productId === product.id);
      const piece = i % 2 && ownPieces.length ? ownPieces[i % ownPieces.length] : undefined;
      const target = piece ?? size;
      if (!target) continue;
      // Some cannot be read, and every seventh was rejected, so nothing waits for it.
      const status = i % 7 === 0 ? 'rejected' : 'pending';
      await db.insert(changeRequests).values({
        targetType: piece ? 'piece_price' : 'size_price',
        targetId: target.id,
        baseVersion: 1,
        after: i % 3 === 0 ? {} : { price: savedPrice },
        requestedBy: f.manager.id,
        status,
        ...(status === 'rejected' ? { decidedAt: new Date() } : {}),
      });
      asked += 1;
      if (status === 'pending' && product.state !== 'archived') wanted.push(product.id);
    }
    expect(asked).toBeGreaterThan(50);
    wanted.sort();
    for (const viewer of [f.owner, f.manager]) {
      const all = [...(await rowsOf({}, viewer)), ...(await rowsOf({ chip: 'archived' }, viewer))];
      expect(all.filter((row) => row.waiting).map((row) => row.id).sort()).toEqual(wanted);
      expect((await rowsOf({ chip: 'waiting' }, viewer)).map((row) => row.id).sort()).toEqual(wanted);
      expect((await counts({}, viewer)).waiting).toBe(wanted.length);
      expect(all.some((row) => row.waiting && row.waitingPaise === null)).toBe(true);
    }
    expect((await rowsOf({}, f.editor)).some((row) => row.waiting)).toBe(false);
  });
});

/** Products straight into the database, each the same to every filter used with them. */
async function many(n: number) {
  return db
    .insert(catalogProducts)
    .values(
      Array.from({ length: n }, (_, i) => ({
        code: `MANY-${i}`,
        name: `Ring ${i}`,
        categoryId: f.categoryId,
        tracking: 'count' as const,
        method: 'piece_rate' as const,
        purity: '92.5' as const,
        finish: 'plain' as const,
      })),
    )
    .returning({ id: catalogProducts.id });
}

describe('a cursor from another search', () => {
  // Every product matches both searches, so a cursor that was wrongly accepted would show rows 51 on.
  it.each<[string, Partial<ListQuery>]>([
    ['text', { q: 'Rin' }],
    ['chip', { chip: 'draft' }],
    ['category', { categoryIds: ['own'] }],
    ['silver', { silver: [{ purity: '92.5', finish: 'plain' }] }],
    ['price method', { method: 'piece_rate' }],
    ['photo filter', { noPhoto: true }],
  ])('starts again from the first page when only the %s differs', async (_, change) => {
    await many(60);
    const base: Partial<ListQuery> = change.q ? { q: 'Ring' } : {};
    const other = { ...base, ...change, ...(change.categoryIds ? { categoryIds: [f.categoryId] } : {}) };
    const after = (await page(base)).next!;
    const fresh = (await page(other)).rows.map((row) => row.id);
    expect(fresh).toHaveLength(50);
    expect((await page({ ...other, after })).rows.map((row) => row.id)).toEqual(fresh);
  });
});

describe('the total', () => {
  it.each(['all', 'on_offer'] as ListChip[])('is right on a later page and on an empty one, for %s', async (chip) => {
    const made = await many(60);
    await db.insert(catalogProductSizes).values(made.map(({ id }) => ({ productId: id, quantity: 9, ...priced(20000) })));
    await db.insert(catalogOffers).values(made.map(({ id }) => ({ productId: id, percentBasisPoints: 500 })));
    const first = await page({ chip });
    const second = await page({ chip, after: first.next! });
    expect([second.rows.length, second.total]).toEqual([10, 60]);
    // Everything after the first page leaves the list before the next page is asked for.
    for (const row of second.rows) await db.update(catalogProducts).set({ state: 'archived' }).where(eq(catalogProducts.id, row.id));
    const empty = await page({ chip, after: first.next! });
    expect([empty.rows.length, empty.total]).toEqual([0, 50]);
  });

  it('follows the search and filters on the on offer chip', async () => {
    const made = await many(3);
    await db.insert(catalogProductSizes).values(made.map(({ id }) => ({ productId: id, quantity: 9, ...priced(20000) })));
    await db.insert(catalogOffers).values(made.map(({ id }) => ({ productId: id, percentBasisPoints: 500 })));
    const found = await page({ chip: 'on_offer', q: 'Ring 1', silver: [{ purity: '92.5', finish: 'plain' }] });
    expect([names(found.rows), found.total]).toEqual([['Ring 1'], 1]);
  });
});

describe('dates, names and the limit', () => {
  it('reads an offer’s dates on India’s day, which starts at 18:30 UTC', async () => {
    const product = await add();
    await f.addSize(product.id, { quantity: 9, ...priced(20000) });
    await db.insert(catalogOffers).values({ productId: product.id, percentBasisPoints: 1000, startsOn: '2026-12-25', endsOn: null });
    const late: PricingDeps = { db, now: () => new Date('2026-12-24T18:45:00Z') };
    const [row] = ok(await listProductPage(f.owner, query({ chip: 'on_offer' }), late)).rows;
    expect(row!.offer).toMatchObject({ running: true, startsOn: '2026-12-25' });
    expect(ok(await countProducts(f.owner, query(), late)).counts.on_offer).toBe(1);
  });

  it('sorts names together whatever their capital letters', async () => {
    for (const name of ['banana', 'Apple', 'apricot', 'Banana 2', 'APPLE 2']) await add({ name });
    expect(names(await rowsOf({ sort: 'name' }))).toEqual(['Apple', 'APPLE 2', 'apricot', 'banana', 'Banana 2']);
  });

  it('uses the usual low stock limit of 1 when no settings are saved', async () => {
    const low = await add({ name: 'low' });
    await f.addSize(low.id, { quantity: 1 });
    const enough = await add({ name: 'enough' });
    await f.addSize(enough.id, { quantity: 2 });
    for (const [name, available] of [['low piece', 1], ['enough pieces', 2]] as const) {
      const product = await add({ name, tracking: 'piece' });
      const size = await f.addSize(product.id);
      for (let i = 0; i < available; i++) await f.addPiece(product.id, size.id);
    }
    const found = await rowsOf({ chip: 'low_stock', sort: 'name' });
    expect(names(found)).toEqual(['low', 'low piece']);
    expect(found.every((row) => row.stock.low)).toBe(true);
    expect((await counts()).low_stock).toBe(2);
  });
});

describe('waits for the database', () => {
  async function full() {
    const product = await add({ tracking: 'piece' });
    const size = await f.addSize(product.id, priceColumns);
    const piece = await f.addPiece(product.id, size.id, priceColumns);
    // A waiting price too, so that every chip has a row and reads everything.
    await f.pendingRequest('piece_price', piece.id);
    await db.insert(catalogOffers).values({ productId: product.id, percentBasisPoints: 500, ...ALL_DATES });
  }

  /** How many statements a read sends. */
  async function statements(run: (d: typeof deps) => Promise<unknown>) {
    const client = postgres(integrationDatabaseUrl, { max: 5, prepare: false });
    let sent = 0;
    try {
      await run({ db: drizzle(client, { schema, logger: { logQuery: () => void (sent += 1) } }), now: () => NOW });
    } finally {
      await client.end();
    }
    return sent;
  }

  it.each(['all', 'on_offer', 'waiting', 'low_stock'] as ListChip[])(
    'the list takes at most 3 trips one after another and 6 statements for %s',
    async (chip) => {
      await full();
      const run = async (d: typeof deps) => ok(await listProductPage(f.manager, query({ chip }), d));
      const trips = await countTrips(run);
      const sent = await statements(run);
      expect((await run({ db, now: () => NOW })).rows).toHaveLength(1);
      console.log(`trips: listProductPage ${chip} ${trips}, statements ${sent}`);
      expect(trips).toBeLessThanOrEqual(3);
      expect(sent).toBeLessThanOrEqual(6);
    },
  );

  it('the counts and find by code take few trips', async () => {
    await full();
    expect(await countTrips((d) => countProducts(f.owner, query(), { ...d, now: () => NOW }))).toBeLessThanOrEqual(2);
    expect(await countTrips((d) => findPiece(f.owner, 'P-1', d))).toBe(1);
  });
});
