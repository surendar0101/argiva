/** Made-up rows and steps for the Prices browser tests. What is seeded is removed when its test ends. */
import { catalogProducts, catalogProductSizes, changeRequests, silverCategories, silverRateHistory } from '@argiva/db';
import type { Page } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { expect } from './admin-fixtures';
import { removeLater } from './admin-modes-cleanup';
import { shopCategory } from './product-seed';
import type { TestDatabase } from './test-people';

export const MODES = ['light', 'dark'] as const;
const MODE_KEY = 'argiva.admin.mode';

const ROUNDING = { stepPaise: 100 as const, mode: 'nearest' as const };
const GST_OFF = { enabled: false, rateBasisPoints: 300 };
const LINES = [{ id: 'm', name: 'Making charge', basis: 'per_gram' as const, value: 2000, customerVisible: true }];

export const newTag = () => randomBytes(4).toString('hex');

/** Keeps the admin in this mode from the start of every page. */
export const inMode = (page: Page, mode: (typeof MODES)[number]) =>
  page.addInitScript(([key, value]) => localStorage.setItem(key!, value!), [MODE_KEY, mode]);

export const expectMode = (page: Page, mode: string) => expect(page.locator('[data-admin-mode]')).toHaveAttribute('data-admin-mode', mode);

/** A silver type at ₹100 a gram with ₹20 a gram making charge. */
export async function seedSilver(db: TestDatabase, tag: string) {
  const [silver] = await db
    .insert(silverCategories)
    .values({ name: `Prices silver ${tag}`, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines: LINES })
    .returning();
  removeLater(async () => {
    await db.delete(silverRateHistory).where(eq(silverRateHistory.categoryId, silver!.id));
    await db.delete(silverCategories).where(eq(silverCategories.id, silver!.id));
  });
  return silver!;
}

/**
 * Published products of one size, two in stock. With a silver type they are worked out from 10 g
 * (₹1,200); without one their price of ₹800 is typed.
 */
export async function seedPublished(db: TestDatabase, tag: string, count: number, silverCategoryId?: string) {
  const category = await shopCategory(db);
  const products = await db
    .insert(catalogProducts)
    .values(
      Array.from({ length: count }, (_, at) => ({
        name: `Priced kada ${at + 1} ${tag}`,
        code: `PK-${at + 1}-${tag}`.toUpperCase(),
        categoryId: category.id,
        state: 'published' as const,
        publishedAt: new Date(),
        tracking: 'count' as const,
        description: 'A product that exists only in the browser tests.',
        ...(silverCategoryId
          ? { method: 'calculator' as const, silverCategoryId }
          : { method: 'piece_rate' as const, purity: '92.5' as const, finish: 'plain' as const }),
      })),
    )
    .returning();
  const paise = silverCategoryId ? 120000 : 80000;
  await db.insert(catalogProductSizes).values(
    products.map((product) => ({
      productId: product.id,
      quantity: 2,
      weightCentigrams: silverCategoryId ? 1000 : null,
      priceBeforeGstPaise: paise,
      priceFinalPaise: paise,
      priceHandSet: !silverCategoryId,
      priceInput: silverCategoryId
        ? { method: 'calculator' as const, weightCentigrams: 1000, ratePaisePerGram: 10000, lines: LINES, overrides: [], rounding: ROUNDING, gst: GST_OFF }
        : { method: 'piece_rate' as const, typedPricePaise: paise, rounding: ROUNDING, gst: GST_OFF },
    })),
  );
  removeLater(async () => {
    const ids = products.map((product) => product.id);
    const sizes = await db.select({ id: catalogProductSizes.id }).from(catalogProductSizes).where(inArray(catalogProductSizes.productId, ids));
    await db.delete(changeRequests).where(inArray(changeRequests.targetId, [...ids, ...sizes.map((size) => size.id)]));
    await db.delete(catalogProductSizes).where(inArray(catalogProductSizes.productId, ids));
    await db.delete(catalogProducts).where(inArray(catalogProducts.id, ids));
  });
  return products;
}

export const shopAddress = (code: string) => `/products/${code.toLowerCase()}`;

/** Only the rows of this test: other tests leave prices of their own, and they must not be published here. */
export async function showOnly(page: Page, tag: string) {
  const ticked = page.getByRole('main').getByRole('checkbox', { name: /^Tick /, checked: true });
  while (await ticked.count()) await ticked.first().uncheck();
  await page.getByLabel('Search by name or code').fill(tag);
}
