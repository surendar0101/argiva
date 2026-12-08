// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import {
  catalogPieces,
  catalogProductOccasions,
  catalogProducts,
  catalogProductSizes,
  categories,
  closeDb,
  getDb,
  occasions,
  silverCategories,
  sizeLists,
  sizeValues,
  stockSettings,
} from '@argiva/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/** What the database itself refuses, whatever the application code does. */

const db = getDb();

let counter = 0;
const unique = (label: string) => `${label}-${++counter}-${Date.now()}`;

/** The name of the constraint that refused the statement. */
async function refusedBy(statement: PromiseLike<unknown>): Promise<string> {
  try {
    await statement;
  } catch (error) {
    for (let current = error; current; current = (current as { cause?: unknown }).cause) {
      const { constraint_name: name } = current as { constraint_name?: string };
      if (name) return name;
    }
    throw error;
  }
  return 'accepted';
}

let categoryId: string;
let silverCategoryId: string;

beforeAll(async () => {
  const [category] = await db.insert(categories).values({ name: 'Catalog test', slug: unique('catalog-test') }).returning();
  categoryId = category!.id;
  const [silver] = await db
    .insert(silverCategories)
    .values({ name: unique('Silver'), ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines: [] })
    .returning();
  silverCategoryId = silver!.id;
});

// The other files share this database and empty some of the tables these rows point at.
afterAll(async () => {
  await db.delete(catalogProductOccasions);
  await db.delete(catalogPieces);
  await db.delete(catalogProductSizes);
  await db.delete(catalogProducts);
  await db.delete(sizeValues);
  await db.delete(sizeLists);
  await db.delete(occasions);
  await db.delete(stockSettings);
  await db.delete(silverCategories).where(eq(silverCategories.id, silverCategoryId));
  await db.delete(categories).where(eq(categories.id, categoryId));
  await closeDb();
});

const pieceRate = (over: Partial<typeof catalogProducts.$inferInsert> = {}) => ({
  code: unique('CODE'),
  name: 'Toe ring',
  categoryId,
  tracking: 'count' as const,
  method: 'piece_rate' as const,
  purity: '92.5' as const,
  finish: 'plain' as const,
  ...over,
});

async function addProduct(over: Partial<typeof catalogProducts.$inferInsert> = {}) {
  const [product] = await db.insert(catalogProducts).values(pieceRate(over)).returning();
  return product!;
}

async function addSize(productId: string) {
  const [size] = await db.insert(catalogProductSizes).values({ productId }).returning();
  return size!;
}

const price = {
  priceBeforeGstPaise: 50000,
  priceFinalPaise: 50000,
  priceHandSet: false,
  priceInput: {
    method: 'piece_rate' as const,
    typedPricePaise: 50000,
    rounding: { stepPaise: 100 as const, mode: 'nearest' as const },
    gst: { enabled: false, rateBasisPoints: 300 },
  },
};

describe('catalog products', () => {
  it('fills the defaults of a new draft', async () => {
    expect(await addProduct()).toMatchObject({
      state: 'draft',
      soldAsPair: false,
      shownFields: { weight: false, perPair: false, breakdownLineIds: [] },
      lineOverrides: [],
      nextPieceNumber: 1,
      version: 1,
      silverCategoryId: null,
      sizeListId: null,
      lowStockLimit: null,
    });
  });

  it('refuses a calculator product without a silver category', async () => {
    const calculator = pieceRate({ method: 'calculator', purity: null, finish: null });
    expect(await refusedBy(db.insert(catalogProducts).values(calculator))).toBe('catalog_products_calculator_silver');
    expect(await refusedBy(db.insert(catalogProducts).values({ ...calculator, silverCategoryId }))).toBe('accepted');
  });

  it.each(['purity', 'finish'] as const)('refuses a piece-rate product without %s', async (field) => {
    const product = pieceRate({ [field]: null });
    expect(await refusedBy(db.insert(catalogProducts).values(product))).toBe('catalog_products_piece_rate_silver');
  });

  it('refuses a product code used twice', async () => {
    const { code } = await addProduct();
    expect(await refusedBy(db.insert(catalogProducts).values(pieceRate({ code })))).toBe('catalog_products_code_unique');
  });
});

describe('sizes and pieces', () => {
  it('refuses a quantity below zero', async () => {
    const { id: productId } = await addProduct();
    expect(await refusedBy(db.insert(catalogProductSizes).values({ productId, quantity: -1 }))).toBe(
      'catalog_product_sizes_quantity_not_negative',
    );
  });

  it('allows one "one size" row per product', async () => {
    const { id: productId } = await addProduct();
    await addSize(productId);
    expect(await refusedBy(db.insert(catalogProductSizes).values({ productId }))).toBe(
      'catalog_product_sizes_product_value_unique',
    );
  });

  it('allows each size value once per product', async () => {
    const [list] = await db.insert(sizeLists).values({ name: unique('Rings') }).returning();
    const [value] = await db.insert(sizeValues).values({ listId: list!.id, label: '12', position: 0 }).returning();
    expect(await refusedBy(db.insert(sizeValues).values({ listId: list!.id, label: '12', position: 1 }))).toBe(
      'size_values_list_label_unique',
    );
    const { id: productId } = await addProduct({ sizeListId: list!.id });
    const row = { productId, sizeValueId: value!.id };
    await db.insert(catalogProductSizes).values(row);
    expect(await refusedBy(db.insert(catalogProductSizes).values(row))).toBe('catalog_product_sizes_product_value_unique');
  });

  const parts = ['priceBeforeGstPaise', 'priceFinalPaise', 'priceHandSet', 'priceInput'] as const;

  it.each(parts)('refuses a size price that lacks %s, or has nothing else', async (part) => {
    const { id: productId } = await addProduct();
    const check = 'catalog_product_sizes_price_complete';
    expect(await refusedBy(db.insert(catalogProductSizes).values({ productId, ...price, [part]: null }))).toBe(check);
    expect(await refusedBy(db.insert(catalogProductSizes).values({ productId, [part]: price[part] }))).toBe(check);
  });

  it.each(parts)('refuses a piece price that lacks %s, or has nothing else', async (part) => {
    const { id: productId } = await addProduct({ tracking: 'piece' });
    const { id: sizeId } = await addSize(productId);
    const piece = { productId, sizeId, code: unique('PIECE'), state: 'waiting_price' as const };
    const check = 'catalog_pieces_price_complete';
    expect(await refusedBy(db.insert(catalogPieces).values({ ...piece, ...price, [part]: null }))).toBe(check);
    expect(await refusedBy(db.insert(catalogPieces).values({ ...piece, [part]: price[part] }))).toBe(check);
  });

  it('keeps a whole price, and refuses a piece code used twice', async () => {
    const { id: productId } = await addProduct({ tracking: 'piece' });
    const { id: sizeId } = await addSize(productId);
    const piece = { productId, sizeId, code: unique('PIECE'), state: 'available' as const, ...price };
    const [saved] = await db.insert(catalogPieces).values(piece).returning();
    expect(saved).toMatchObject({ ...price, lineOverrides: [], version: 1 });
    expect(await refusedBy(db.insert(catalogPieces).values(piece))).toBe('catalog_pieces_code_unique');
  });

  it("refuses a piece on another product's size", async () => {
    const mine = await addProduct({ tracking: 'piece' });
    const other = await addProduct({ tracking: 'piece' });
    const { id: sizeId } = await addSize(mine.id);
    const { id: otherSizeId } = await addSize(other.id);
    const piece = { productId: mine.id, sizeId, code: unique('PIECE'), state: 'waiting_price' as const };
    const key = 'catalog_pieces_size_product_fk';
    expect(await refusedBy(db.insert(catalogPieces).values({ ...piece, sizeId: otherSizeId }))).toBe(key);
    await db.insert(catalogPieces).values(piece);
    const moved = db.update(catalogPieces).set({ productId: other.id }).where(eq(catalogPieces.code, piece.code));
    expect(await refusedBy(moved)).toBe(key);
  });

  it('starts a price version of its own on sizes and pieces', async () => {
    const { id: productId } = await addProduct({ tracking: 'piece' });
    const size = await addSize(productId);
    const [piece] = await db
      .insert(catalogPieces)
      .values({ productId, sizeId: size.id, code: unique('PIECE'), state: 'waiting_price' })
      .returning();
    expect([size.priceVersion, piece!.priceVersion]).toEqual([1, 1]);
  });

  it('refuses the same occasion twice on one product', async () => {
    const { id: productId } = await addProduct();
    const [occasion] = await db.insert(occasions).values({ name: unique('Wedding') }).returning();
    const row = { productId, occasionId: occasion!.id };
    await db.insert(catalogProductOccasions).values(row);
    expect(await refusedBy(db.insert(catalogProductOccasions).values(row))).toBe(
      'catalog_product_occasions_product_id_occasion_id_pk',
    );
  });
});

describe('stock settings', () => {
  it('holds one row, warning at one item', async () => {
    const [row] = await db.insert(stockSettings).values({}).returning();
    expect(row).toEqual({ id: 1, lowStockLimit: 1 });
    expect(await refusedBy(db.insert(stockSettings).values({ id: 2 }))).toBe('stock_settings_single_row');
  });
});
