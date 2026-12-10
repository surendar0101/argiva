// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import {
  catalogPhotos,
  catalogPhotoUploads,
  catalogOffers,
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
  users,
} from '@argiva/db';
import { and, asc, count, eq, gt, isNull, lte } from 'drizzle-orm';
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
let userId: string;

beforeAll(async () => {
  const [category] = await db.insert(categories).values({ name: 'Catalog test', slug: unique('catalog-test') }).returning();
  categoryId = category!.id;
  const [silver] = await db
    .insert(silverCategories)
    .values({ name: unique('Silver'), ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines: [] })
    .returning();
  silverCategoryId = silver!.id;
  const [user] = await db
    .insert(users)
    .values({ name: 'Catalog test', email: `${unique('catalog')}@example.test`, role: 'owner' })
    .returning();
  userId = user!.id;
});

// The other files share this database and empty some of the tables these rows point at.
afterAll(async () => {
  await db.delete(catalogOffers);
  await db.delete(catalogProductOccasions);
  await db.delete(catalogPhotoUploads);
  await db.delete(catalogPhotos);
  await db.delete(catalogPieces);
  await db.delete(catalogProductSizes);
  await db.delete(catalogProducts);
  await db.delete(sizeValues);
  await db.delete(sizeLists);
  await db.delete(occasions);
  await db.delete(stockSettings);
  await db.delete(silverCategories).where(eq(silverCategories.id, silverCategoryId));
  await db.delete(categories).where(eq(categories.id, categoryId));
  await db.delete(users).where(eq(users.id, userId));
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

const photo = (productId: string, over: Partial<typeof catalogPhotos.$inferInsert> = {}) => ({
  productId,
  position: 0,
  keyPrefix: unique(`photos/${productId}`),
  width: 1200,
  height: 900,
  alt: 'Toe ring',
  createdBy: userId,
  ...over,
});

const upload = (productId: string, over: Partial<typeof catalogPhotoUploads.$inferInsert> = {}) => ({
  productId,
  key: unique('pending/'),
  contentType: 'image/jpeg',
  bytes: 1000,
  createdBy: userId,
  expiresAt: new Date(Date.now() + 600_000),
  ...over,
});

async function addPhoto(productId: string, over: Partial<typeof catalogPhotos.$inferInsert> = {}) {
  const [row] = await db.insert(catalogPhotos).values(photo(productId, over)).returning();
  return row!;
}

async function addPiece(productId: string) {
  const { id: sizeId } = await addSize(productId);
  const [piece] = await db
    .insert(catalogPieces)
    .values({ productId, sizeId, code: unique('PIECE'), state: 'waiting_price' })
    .returning();
  return piece!;
}

describe('photos and publishing', () => {
  it('starts a product unpublished and records who published it', async () => {
    const product = await addProduct();
    expect([product.publishedAt, product.publishedBy]).toEqual([null, null]);
    const missing = db
      .update(catalogProducts)
      .set({ publishedBy: '00000000-0000-4000-8000-000000000000' })
      .where(eq(catalogProducts.id, product.id));
    expect(await refusedBy(missing)).toBe('catalog_products_published_by_users_id_fk');
  });

  it.each([
    ['photo', catalogPhotos, photo, 'catalog_photos_piece_product_fk'],
    ['upload', catalogPhotoUploads, upload, 'catalog_photo_uploads_piece_product_fk'],
  ] as const)("refuses a %s on another product's piece", async (_, table, values, key) => {
    const mine = await addProduct({ tracking: 'piece' });
    const other = await addProduct({ tracking: 'piece' });
    const piece = await addPiece(mine.id);
    const otherPiece = await addPiece(other.id);
    expect(await refusedBy(db.insert(table).values(values(mine.id, { pieceId: otherPiece.id })))).toBe(key);
    expect(await refusedBy(db.insert(table).values(values(mine.id, { pieceId: piece.id })))).toBe('accepted');
    expect(await refusedBy(db.insert(table).values(values(mine.id, { pieceId: null })))).toBe('accepted');
  });

  it('refuses a file place or upload key used twice', async () => {
    const { id: productId } = await addProduct();
    const first = await addPhoto(productId);
    expect(await refusedBy(db.insert(catalogPhotos).values(photo(productId, { keyPrefix: first.keyPrefix })))).toBe(
      'catalog_photos_key_prefix_unique',
    );
    const waiting = upload(productId);
    await db.insert(catalogPhotoUploads).values(waiting);
    expect(await refusedBy(db.insert(catalogPhotoUploads).values(waiting))).toBe('catalog_photo_uploads_key_unique');
  });

  it('refuses impossible positions and sizes', async () => {
    const { id: productId } = await addProduct();
    expect(await refusedBy(db.insert(catalogPhotos).values(photo(productId, { position: -1 })))).toBe(
      'catalog_photos_position_not_negative',
    );
    for (const side of ['width', 'height'] as const) {
      expect(await refusedBy(db.insert(catalogPhotos).values(photo(productId, { [side]: 0 })))).toBe(
        'catalog_photos_size_positive',
      );
    }
    expect(await refusedBy(db.insert(catalogPhotoUploads).values(upload(productId, { bytes: 0 })))).toBe(
      'catalog_photo_uploads_bytes_positive',
    );
  });

  it('lets a waiting upload replace only a photo of the same product, and drops it with that photo', async () => {
    const { id: productId } = await addProduct();
    const { id: otherId } = await addProduct();
    const mine = await addPhoto(productId);
    const theirs = await addPhoto(otherId);
    expect(
      await refusedBy(db.insert(catalogPhotoUploads).values(upload(productId, { replacesPhotoId: theirs.id }))),
    ).toBe('catalog_photo_uploads_replaces_product_fk');
    const [waiting] = await db
      .insert(catalogPhotoUploads)
      .values(upload(productId, { replacesPhotoId: mine.id }))
      .returning();
    // Replacing in place keeps the row, so the waiting upload stays.
    await db.update(catalogPhotos).set({ keyPrefix: unique('photos/new') }).where(eq(catalogPhotos.id, mine.id));
    const found = () => db.select().from(catalogPhotoUploads).where(eq(catalogPhotoUploads.id, waiting!.id));
    expect(await found()).toHaveLength(1);
    await db.delete(catalogPhotos).where(eq(catalogPhotos.id, mine.id));
    expect(await found()).toEqual([]);
  });

  it("counts and orders a product's own photos apart from a piece's, and finds expired uploads", async () => {
    const { id: productId } = await addProduct({ tracking: 'piece' });
    const piece = await addPiece(productId);
    const second = await addPhoto(productId, { position: 1 });
    const first = await addPhoto(productId, { position: 0 });
    await addPhoto(productId, { pieceId: piece.id });
    const now = new Date();
    const expired = upload(productId, { expiresAt: new Date(now.getTime() - 1000) });
    await db.insert(catalogPhotoUploads).values([expired, upload(productId), upload(productId, { pieceId: piece.id })]);

    const own = and(eq(catalogPhotos.productId, productId), isNull(catalogPhotos.pieceId));
    const ordered = await db.select().from(catalogPhotos).where(own).orderBy(asc(catalogPhotos.position));
    expect(ordered.map((row) => row.id)).toEqual([first.id, second.id]);
    const [pending] = await db
      .select({ total: count() })
      .from(catalogPhotoUploads)
      .where(
        and(
          eq(catalogPhotoUploads.productId, productId),
          isNull(catalogPhotoUploads.pieceId),
          gt(catalogPhotoUploads.expiresAt, now),
        ),
      );
    expect(pending!.total).toBe(1);
    const old = await db
      .select({ key: catalogPhotoUploads.key })
      .from(catalogPhotoUploads)
      .where(and(eq(catalogPhotoUploads.productId, productId), lte(catalogPhotoUploads.expiresAt, now)));
    expect(old).toEqual([{ key: expired.key }]);
  });
});

describe('stock settings', () => {
  it('holds one row, warning at one item', async () => {
    const [row] = await db.insert(stockSettings).values({}).returning();
    expect(row).toEqual({ id: 1, lowStockLimit: 1 });
    expect(await refusedBy(db.insert(stockSettings).values({ id: 2 }))).toBe('stock_settings_single_row');
  });
});

describe('offers', () => {
  const offerFor = async () => {
    const product = await addProduct();
    const size = await addSize(product.id);
    const [piece] = await db
      .insert(catalogPieces)
      .values({ productId: product.id, sizeId: size.id, code: unique('P'), state: 'available' })
      .returning();
    return { product, size, piece: piece! };
  };

  it('takes a percentage for a product and a price for a size or piece, once each', async () => {
    const { product, size, piece } = await offerFor();
    expect(await refusedBy(db.insert(catalogOffers).values({ productId: product.id, percentBasisPoints: 1000 }))).toBe('accepted');
    expect(await refusedBy(db.insert(catalogOffers).values({ sizeId: size.id, priceBeforeGstPaise: 4000 }))).toBe('accepted');
    expect(await refusedBy(db.insert(catalogOffers).values({ pieceId: piece.id, priceBeforeGstPaise: 4000, endsOn: '2026-12-31' }))).toBe('accepted');
    expect(await refusedBy(db.insert(catalogOffers).values({ productId: product.id, percentBasisPoints: 500 }))).toBe('catalog_offers_product_unique');
    expect(await refusedBy(db.insert(catalogOffers).values({ sizeId: size.id, priceBeforeGstPaise: 3000 }))).toBe('catalog_offers_size_unique');
    expect(await refusedBy(db.insert(catalogOffers).values({ pieceId: piece.id, priceBeforeGstPaise: 3000 }))).toBe('catalog_offers_piece_unique');
  });

  it('keeps a removed offer as a row with no value, and starts counting versions at 1', async () => {
    const { product } = await offerFor();
    const [row] = await db.insert(catalogOffers).values({ productId: product.id }).returning();
    expect(row).toMatchObject({ percentBasisPoints: null, priceBeforeGstPaise: null, startsOn: null, endsOn: null, version: 1 });
  });

  it('refuses a row for none, or more than one, of product, size and piece', async () => {
    const { product, size } = await offerFor();
    expect(await refusedBy(db.insert(catalogOffers).values({ priceBeforeGstPaise: 100 }))).toBe('catalog_offers_one_target');
    expect(await refusedBy(db.insert(catalogOffers).values({ productId: product.id, sizeId: size.id }))).toBe('catalog_offers_one_target');
  });

  it('refuses the wrong kind of value, or values out of range', async () => {
    const { product, size, piece } = await offerFor();
    const refused = (values: typeof catalogOffers.$inferInsert) => refusedBy(db.insert(catalogOffers).values(values));
    expect(await refused({ productId: product.id, priceBeforeGstPaise: 100 })).toBe('catalog_offers_value_kind');
    expect(await refused({ sizeId: size.id, percentBasisPoints: 100 })).toBe('catalog_offers_value_kind');
    expect(await refused({ pieceId: piece.id, percentBasisPoints: 100 })).toBe('catalog_offers_value_kind');
    expect(await refused({ productId: product.id, percentBasisPoints: 0 })).toBe('catalog_offers_percent_range');
    expect(await refused({ productId: product.id, percentBasisPoints: 10000 })).toBe('catalog_offers_percent_range');
    expect(await refused({ sizeId: size.id, priceBeforeGstPaise: 0 })).toBe('catalog_offers_price_positive');
  });

  it('refuses an end before the start, and accepts the same day', async () => {
    const { size, piece } = await offerFor();
    expect(await refusedBy(db.insert(catalogOffers).values({ sizeId: size.id, priceBeforeGstPaise: 100, startsOn: '2026-12-20', endsOn: '2026-12-19' }))).toBe(
      'catalog_offers_dates_order',
    );
    expect(await refusedBy(db.insert(catalogOffers).values({ pieceId: piece.id, priceBeforeGstPaise: 100, startsOn: '2026-12-20', endsOn: '2026-12-20' }))).toBe('accepted');
  });

  it('goes with its product, size or piece when that is removed', async () => {
    const { size, piece } = await offerFor();
    await db.insert(catalogOffers).values({ sizeId: size.id, priceBeforeGstPaise: 100 });
    await db.insert(catalogOffers).values({ pieceId: piece.id, priceBeforeGstPaise: 100 });
    await db.delete(catalogPieces).where(eq(catalogPieces.id, piece.id));
    await db.delete(catalogProductSizes).where(eq(catalogProductSizes.id, size.id));
    expect(await db.select().from(catalogOffers).where(eq(catalogOffers.sizeId, size.id))).toEqual([]);
    expect(await db.select().from(catalogOffers).where(eq(catalogOffers.pieceId, piece.id))).toEqual([]);
  });
});
