// Shared by the stock and piece integration tests: people, the things a product refers to, and
// helpers that make products and read rows back.
import {
  auditLogs,
  catalogOffers,
  catalogPhotos,
  catalogPhotoUploads,
  catalogPieces,
  catalogProductOccasions,
  catalogProducts,
  catalogProductSizes,
  catalogProductStyles,
  categories,
  changeRequests,
  closeDb,
  getDb,
  silverCategories,
  sizeLists,
  sizeValues,
  stockSettings,
  users,
  type UserRole,
} from '@argiva/db';
import type { ChargeLine } from '@argiva/pricing';
import { asc, eq, inArray } from 'drizzle-orm';
import type { Viewer } from '../src/server/auth/guard';
import type { ProductDraft } from '../src/server/admin/product-draft';
import { createProduct } from '../src/server/admin/products';

export const db = getDb();

type Result = { ok: boolean; reason?: string; message?: string };
export function ok<T extends Result>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`refused: ${result.reason} (${result.message})`);
  return result as Extract<T, { ok: true }>;
}

export const NOWHERE = '00000000-0000-4000-8000-000000000000';
export const designLine: ChargeLine = { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true };

export const priceColumns = {
  priceBeforeGstPaise: 80000,
  priceFinalPaise: 82400,
  priceHandSet: false,
  priceInput: {
    method: 'piece_rate' as const,
    typedPricePaise: 80000,
    rounding: { stepPaise: 100 as const, mode: 'nearest' as const },
    gst: { enabled: true, rateBasisPoints: 300 },
  },
};
export const savedPrice = { beforeGstPaise: 80000, finalPaise: 82400, handSet: false, input: priceColumns.priceInput };

/** Sets up what products refer to. Call `setUp` before the tests and `tearDown` after them. */
export function catalogFixtures(tag: string) {
  let counter = 0;
  const next = () => `${tag}-${++counter}`;
  const made = { categories: [] as string[], silver: [] as string[], lists: [] as string[] };

  const f = {
    owner: null as unknown as Viewer,
    manager: null as unknown as Viewer,
    editor: null as unknown as Viewer,
    support: null as unknown as Viewer,
    categoryId: '',
    silverId: '',
    /** Sizes 12 and 14, and a retired 16. */
    listId: '',
    size12: '',
    size14: '',
    retiredSize: '',
    /** A value of another list. */
    otherSize: '',
    next,

    async addPerson(role: UserRole): Promise<Viewer> {
      const [user] = await db
        .insert(users)
        .values({ email: `${next()}@example.test`, name: `${tag} ${role}`, role })
        .returning();
      return { id: user!.id, name: user!.name, email: user!.email, role: role as Viewer['role'] };
    },

    async addList(labels: [string, boolean][]) {
      const [list] = await db.insert(sizeLists).values({ name: next() }).returning();
      made.lists.push(list!.id);
      const values = await db
        .insert(sizeValues)
        .values(labels.map(([label, retired], position) => ({ listId: list!.id, label, retired, position })))
        .returning();
      return { id: list!.id, values: values.map((value) => value.id) };
    },

    async setUp() {
      f.owner = await f.addPerson('owner');
      f.manager = await f.addPerson('manager');
      f.editor = await f.addPerson('catalog_editor');
      f.support = await f.addPerson('support');
      const [category] = await db.insert(categories).values({ name: next(), slug: `${next()}-${Date.now()}` }).returning();
      made.categories.push(category!.id);
      f.categoryId = category!.id;
      const [silver] = await db
        .insert(silverCategories)
        .values({ name: next(), ratePaisePerGram: 10000, purity: '80', purityVerified: true, finish: 'oxidised', lines: [designLine] })
        .returning();
      made.silver.push(silver!.id);
      f.silverId = silver!.id;
      const list = await f.addList([['12', false], ['14', false], ['16', true]]);
      f.listId = list.id;
      [f.size12, f.size14, f.retiredSize] = list.values as [string, string, string];
      f.otherSize = (await f.addList([['S', false]])).values[0]!;
    },

    async emptyCatalog() {
      await db.delete(changeRequests).where(inArray(changeRequests.targetType, ['size_price', 'piece_price', 'product_offer', 'size_offer', 'piece_offer']));
      await db.delete(catalogProductOccasions);
      await db.delete(catalogProductStyles);
      // Uploads and photos point at pieces and products.
      await db.delete(catalogPhotoUploads);
      await db.delete(catalogPhotos);
      await db.delete(catalogOffers);
      await db.delete(catalogPieces);
      await db.delete(catalogProductSizes);
      await db.delete(catalogProducts);
      await db.delete(stockSettings);
    },

    // The other files share this database and empty some of the tables these rows point at.
    async tearDown() {
      await f.emptyCatalog();
      await db.delete(sizeValues).where(inArray(sizeValues.listId, made.lists));
      await db.delete(sizeLists).where(inArray(sizeLists.id, made.lists));
      await db.delete(silverCategories).where(inArray(silverCategories.id, made.silver));
      await db.delete(categories).where(inArray(categories.id, made.categories));
      await closeDb();
    },

    draft(over: Partial<ProductDraft> = {}): ProductDraft {
      const base: ProductDraft = {
        name: 'Toe ring',
        code: next().toUpperCase(),
        categoryId: f.categoryId,
        tracking: 'piece',
        method: 'piece_rate',
        purity: '92.5',
        finish: 'plain',
      };
      return { ...base, ...over };
    },

    calculator(over: Partial<ProductDraft> = {}): ProductDraft {
      return f.draft({ name: 'Kada', method: 'calculator', silverCategoryId: f.silverId, ...over });
    },

    async make(draft: ProductDraft = f.draft()) {
      const saved = ok(await createProduct(f.owner, draft));
      return { ...draft, id: saved.id, expectedVersion: saved.version };
    },

    /** A product with its one size row, added straight to the database. */
    async withSize(draft: ProductDraft = f.draft(), over: Partial<typeof catalogProductSizes.$inferInsert> = {}) {
      const product = await f.make(draft);
      const size = await f.addSize(product.id, over);
      return { product, size };
    },

    async addSize(productId: string, over: Partial<typeof catalogProductSizes.$inferInsert> = {}) {
      const [size] = await db.insert(catalogProductSizes).values({ productId, ...over }).returning();
      return size!;
    },

    async addPiece(productId: string, sizeId: string, over: Partial<typeof catalogPieces.$inferInsert> = {}) {
      const [piece] = await db
        .insert(catalogPieces)
        .values({ productId, sizeId, code: next().toUpperCase(), state: 'available', weightCentigrams: 100, ...over })
        .returning();
      return piece!;
    },

    async pendingRequest(targetType: 'size_price' | 'piece_price', targetId: string) {
      const [request] = await db
        .insert(changeRequests)
        .values({ targetType, targetId, baseVersion: 1, after: {}, requestedBy: f.manager.id })
        .returning();
      return request!.id;
    },

    product: async (id: string) => (await db.select().from(catalogProducts).where(eq(catalogProducts.id, id)))[0]!,
    size: async (id: string) => (await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.id, id)))[0]!,
    sizes: (productId: string) =>
      db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, productId)).orderBy(asc(catalogProductSizes.id)),
    piece: async (id: string) => (await db.select().from(catalogPieces).where(eq(catalogPieces.id, id)))[0]!,
    pieces: (productId: string) =>
      db.select().from(catalogPieces).where(eq(catalogPieces.productId, productId)).orderBy(asc(catalogPieces.code)),
    request: async (id: string) => (await db.select().from(changeRequests).where(eq(changeRequests.id, id)))[0]!,
    audit: (entityId: string) =>
      db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId)).orderBy(asc(auditLogs.createdAt)),
    setState: (id: string, state: 'draft' | 'published' | 'archived') =>
      db.update(catalogProducts).set({ state }).where(eq(catalogProducts.id, id)),
  };
  return f;
}
