/**
 * Made-up products for the both-modes screenshots, so each screen is full: a draft with two sizes,
 * pieces in every state, photos, saved prices (now out of date), a price waiting for the Owner and
 * an offer; a published piece-rate product low in stock; and an archived one. Every name holds `tag`,
 * which the lists are searched by. They sit in a category of their own that is switched off, so the shop
 * never lists them, and are removed when the test ends (`removeSeeded`).
 */
import {
  catalogOffers,
  catalogPhotos,
  catalogPhotoUploads,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  categories,
  changeRequests,
  silverCategories,
  sizeLists,
  sizeValues,
} from '@argiva/db';
import type { Page } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import sharp from 'sharp';
import { expect, signIn, test } from './admin-fixtures';
import { removeLater } from './admin-modes-cleanup';
import { addOwnPerson, type TestDatabase } from './test-people';

const ROUNDING = { stepPaise: 100 as const, mode: 'nearest' as const };
const GST = { enabled: false, rateBasisPoints: 300 };
const LINES = [{ id: 'm', name: 'Making charge', basis: 'per_gram' as const, value: 2000, customerVisible: true }];

/** A calculator price saved when silver was ₹100 a gram: the category now says ₹120. */
const calculated = (weightCentigrams: number, paise: number, handSet = false) => ({
  weightCentigrams,
  priceBeforeGstPaise: paise,
  priceFinalPaise: paise,
  priceHandSet: handSet,
  priceInput: handSet
    ? { method: 'calculator' as const, weightCentigrams, ratePaisePerGram: 10000, lines: LINES, overrides: [], typedPricePaise: paise, rounding: ROUNDING, gst: GST }
    : { method: 'calculator' as const, weightCentigrams, ratePaisePerGram: 10000, lines: LINES, overrides: [], rounding: ROUNDING, gst: GST },
});

const typed = (paise: number) => ({
  priceBeforeGstPaise: paise,
  priceFinalPaise: paise,
  priceHandSet: true,
  priceInput: { method: 'piece_rate' as const, typedPricePaise: paise, rounding: ROUNDING, gst: GST },
});

export interface SeededProducts {
  tag: string;
  /** The draft that has everything. */
  id: string;
  name: string;
}

async function insertProducts(db: TestDatabase, tag: string) {
  const [category] = await db
    .insert(categories)
    .values({ name: `Modes category ${tag}`, slug: `modes-${tag}`, isActive: false })
    .returning();
  const [silver] = await db
    .insert(silverCategories)
    .values({ name: `Modes silver ${tag}`, ratePaisePerGram: 12000, purity: '92.5', finish: 'plain', lines: LINES })
    .returning();
  const [list] = await db.insert(sizeLists).values({ name: `Modes sizes ${tag}` }).returning();
  const values = await db
    .insert(sizeValues)
    .values(['12', '14'].map((label, position) => ({ listId: list!.id, label, position })))
    .returning();
  const productIds: string[] = [];
  removeLater(async () => {
    await db.delete(catalogPhotoUploads).where(inArray(catalogPhotoUploads.productId, productIds));
    await db.delete(catalogPhotos).where(inArray(catalogPhotos.productId, productIds));
    await db.delete(catalogPieces).where(inArray(catalogPieces.productId, productIds));
    // Offers go with their product, size or piece.
    await db.delete(catalogProductSizes).where(inArray(catalogProductSizes.productId, productIds));
    await db.delete(catalogProducts).where(inArray(catalogProducts.id, productIds));
    await db.delete(sizeValues).where(eq(sizeValues.listId, list!.id));
    await db.delete(sizeLists).where(eq(sizeLists.id, list!.id));
    await db.delete(silverCategories).where(eq(silverCategories.id, silver!.id));
    await db.delete(categories).where(eq(categories.id, category!.id));
  });

  const name = `Modes ring ${tag}`;
  const code = `MR-${tag}`.toUpperCase();
  const [ring] = await db
    .insert(catalogProducts)
    .values({
      name,
      code,
      categoryId: category!.id,
      tracking: 'piece',
      method: 'calculator',
      silverCategoryId: silver!.id,
      sizeListId: list!.id,
      description: 'A plain ring with a polished edge.',
      careInstructions: 'Keep dry. Wipe with a soft cloth.',
      nextPieceNumber: 7,
    })
    .returning();
  productIds.push(ring!.id);
  const sizes = await db
    .insert(catalogProductSizes)
    .values(values.map((value) => ({ productId: ring!.id, sizeValueId: value.id })))
    .returning();
  const piece = (number: number, state: 'available' | 'waiting_price' | 'sold' | 'withdrawn') => ({
    productId: ring!.id,
    sizeId: sizes[number % 2]!.id,
    code: `${code}-${number}`,
    state,
  });
  await db.insert(catalogPieces).values([
    { ...piece(1, 'available'), ...calculated(1000, 120000) },
    { ...piece(2, 'available'), ...calculated(1100, 132000) },
    { ...piece(3, 'waiting_price'), weightCentigrams: 1050 },
    { ...piece(4, 'sold'), ...calculated(900, 108000) },
    { ...piece(5, 'withdrawn'), weightCentigrams: 950 },
    { ...piece(6, 'available'), ...calculated(1200, 150000, true) },
  ]);
  await db.insert(catalogOffers).values({ productId: ring!.id, percentBasisPoints: 1000 });

  const [anklet] = await db
    .insert(catalogProducts)
    .values({
      name: `Modes anklet ${tag}`,
      code: `MA-${tag}`.toUpperCase(),
      categoryId: category!.id,
      state: 'published',
      tracking: 'count',
      method: 'piece_rate',
      purity: '92.5',
      finish: 'plain',
      sizeListId: list!.id,
    })
    .returning();
  productIds.push(anklet!.id);
  await db
    .insert(catalogProductSizes)
    .values(values.map((value, index) => ({ productId: anklet!.id, sizeValueId: value.id, quantity: index, ...typed(80000 + index * 5000) })));
  const [bangle] = await db.insert(catalogProducts).values({
    name: `Modes bangle ${tag}`,
    code: `MB-${tag}`.toUpperCase(),
    categoryId: category!.id,
    state: 'archived',
    tracking: 'count',
    method: 'piece_rate',
    purity: '92.5',
    finish: 'plain',
  }).returning();
  productIds.push(bangle!.id);
  return { id: ring!.id, name, code };
}

const picture = async (name: string, r: number) => ({
  name,
  mimeType: 'image/jpeg',
  buffer: await sharp({ create: { width: 900, height: 600, channels: 3, background: { r, g: 120, b: 160 } } })
    .jpeg()
    .toBuffer(),
});

/** Signs in a new Owner, then makes the products: the photos and the waiting price go through the screens. */
export async function seedProducts(page: Page, db: TestDatabase, openBrowser: () => Promise<Page>): Promise<SeededProducts> {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  const tag = `${owner.id.slice(0, 8)}-${randomInt(100000)}`;
  // The waiting price is the only request this new Manager makes. Removed first, before the products.
  const removeRequest = () => db.delete(changeRequests).where(eq(changeRequests.requestedBy, manager.id));
  const { id, name, code } = await insertProducts(db, tag);
  removeLater(removeRequest);

  await signIn(page, owner);
  await page.goto(`/admin/products/${id}/photos`, { waitUntil: 'networkidle' });
  await page.getByLabel('Add photos', { exact: true }).setInputFiles([await picture('first.jpg', 200), await picture('second.jpg', 40)]);
  await expect(page.getByRole('region', { name: 'Product photos' }).getByRole('img')).toHaveCount(2, { timeout: 30_000 });

  const theirs = await openBrowser();
  await signIn(theirs, manager);
  await theirs.goto(`/admin/products/${id}/price`, { waitUntil: 'networkidle' });
  await theirs.getByRole('button', { name: `Send price for ${code}-2 for approval` }).click();
  await expect(theirs.getByRole('status').filter({ hasText: /^Sent for approval\./ })).toBeVisible();
  return { tag, id, name };
}
