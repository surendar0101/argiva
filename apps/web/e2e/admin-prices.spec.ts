/** Changing a rate, reviewing the prices it leaves out of date, publishing them, and deciding many requests together. */
import { catalogProducts, catalogProductSizes, categories, silverCategories } from '@argiva/db';
import type { Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { accessible, expect, heading, signIn, test } from './admin-fixtures';
import { addOwnPerson } from './test-people';

const GST_OFF = { enabled: false, rateBasisPoints: 300 };
const ROUNDING = { stepPaise: 100 as const, mode: 'nearest' as const };

/** The phone width this screen is made for, and a computer's. */
const PHONE = { width: 360, height: 780 };
const DESKTOP = { width: 1280, height: 800 };

/** Only the rows of this test: other tests leave prices of their own, and they must not be published here. */
async function showOnly(page: Page, tag: string) {
  await page.getByRole('button', { name: 'Untick all shown' }).click();
  await page.getByLabel('Search by name or code').fill(tag);
}

test('change a rate, review, publish, and the product shows the new price', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const tag = `${owner.id.slice(0, 8)}-${Date.now() % 100000}`;
  const lines = [{ id: 'm', name: 'Making charge', basis: 'per_gram' as const, value: 2000, customerVisible: true }];
  const [silver] = await db
    .insert(silverCategories)
    .values({ name: `Review silver ${tag}`, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines })
    .returning();
  const [category] = await db.select().from(categories).limit(1);
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name: `Review kada ${tag}`,
      code: `RK-${tag}`.toUpperCase(),
      categoryId: category!.id,
      tracking: 'count',
      method: 'calculator',
      silverCategoryId: silver!.id,
    })
    .returning();
  // 10 g at ₹100 a gram and ₹20 a gram making charge: ₹1,200.
  await db.insert(catalogProductSizes).values({
    productId: product!.id,
    weightCentigrams: 1000,
    quantity: 2,
    priceBeforeGstPaise: 120000,
    priceFinalPaise: 120000,
    priceHandSet: false,
    priceInput: {
      method: 'calculator',
      weightCentigrams: 1000,
      ratePaisePerGram: 10000,
      lines,
      overrides: [],
      rounding: ROUNDING,
      gst: GST_OFF,
    },
  });

  await signIn(page, owner);
  await page.setViewportSize(DESKTOP);
  await page.goto(`/admin/categories/${silver!.id}`, { waitUntil: 'networkidle' });
  await page.getByLabel('Silver rate per gram (rupees)').fill('120');
  await page.getByRole('button', { name: 'Save category' }).click();
  await expect(page.getByText('Saved. The change applies now.')).toBeVisible();
  // Saving a rate changes no price.
  await page.getByRole('link', { name: 'Review the prices' }).click();
  await expect(heading(page, 'Prices')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await showOnly(page, tag);

  const row = page.getByRole('row', { name: new RegExp(`Review kada ${tag}`) });
  await expect(row.getByTestId('now')).toContainText('₹1,200');
  await expect(row.getByTestId('new')).toContainText('₹1,400');
  await expect(row.getByTestId('difference')).toContainText('₹200 more');
  await expect(row.getByRole('checkbox')).not.toBeChecked();
  await row.getByRole('checkbox').check();
  await expect(page.getByRole('button', { name: 'Publish 1 ticked price' })).toBeEnabled();
  await accessible(page);

  // The same table on a phone: cards, no sideways scrolling, touch-sized tick.
  await page.setViewportSize(PHONE);
  await expect(row).toBeVisible();
  const box = await row.getByRole('checkbox').locator('xpath=..').boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await accessible(page);
  await page.setViewportSize(DESKTOP);

  await page.getByRole('button', { name: 'Publish 1 ticked price' }).click();
  await expect(page.getByRole('region', { name: 'Check before publishing' })).toContainText('1 price will be saved and apply now.');
  await accessible(page);
  await page.getByRole('button', { name: 'Publish 1 price' }).click();
  const result = page.getByRole('status').filter({ hasText: 'Saved 1 price. They apply now.' });
  await expect(result).toBeVisible();
  // The rows are read again: this price is up to date now, and the answer stays.
  await expect(page.getByRole('row', { name: new RegExp(`Review kada ${tag}`) })).toHaveCount(0);
  await expect(result).toBeVisible();
  await accessible(page);

  await page.goto(`/admin/products/${product!.id}/price`);
  await expect(page.getByText(/Price in use:/)).toContainText('₹1,400');
  const [size] = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, product!.id));
  expect(size).toMatchObject({ priceFinalPaise: 140000, priceVersion: 2 });
});

test('a Manager changes many prices, and the Owner decides the requests together', async ({ page, db, openBrowser }) => {
  test.slow();
  const manager = await addOwnPerson(db, 'manager');
  const owner = await addOwnPerson(db, 'owner');
  const tag = `${manager.id.slice(0, 8)}-${Date.now() % 100000}`;
  const [category] = await db.select().from(categories).limit(1);
  const sizes = [];
  for (const name of ['One', 'Two']) {
    const [product] = await db
      .insert(catalogProducts)
      .values({
        name: `Bulk ring ${name} ${tag}`,
        code: `BR-${name}-${tag}`.toUpperCase(),
        categoryId: category!.id,
        tracking: 'count',
        method: 'piece_rate',
        purity: '92.5',
        finish: 'plain',
      })
      .returning();
    const [size] = await db
      .insert(catalogProductSizes)
      .values({
        productId: product!.id,
        quantity: 3,
        priceBeforeGstPaise: 80000,
        priceFinalPaise: 80000,
        priceHandSet: true,
        priceInput: { method: 'piece_rate', typedPricePaise: 80000, rounding: ROUNDING, gst: GST_OFF },
      })
      .returning();
    sizes.push(size!);
  }

  await signIn(page, manager);
  await page.setViewportSize(DESKTOP);
  await page.goto('/admin/prices?tab=many', { waitUntil: 'networkidle' });
  await expect(page.getByRole('link', { name: 'Change many' })).toHaveAttribute('aria-current', 'page');
  await showOnly(page, tag);
  await page.getByRole('button', { name: 'Tick all shown', exact: true }).click();
  await page.getByLabel('Amount').fill('10');
  await page.getByLabel('In', { exact: true }).selectOption('percent');
  await expect(page.getByTestId('new').filter({ hasText: '₹880' })).toHaveCount(2);
  await accessible(page);
  await page.setViewportSize(PHONE);
  await accessible(page);
  await page.setViewportSize(DESKTOP);
  await page.getByRole('button', { name: 'Publish 2 ticked prices' }).click();
  await expect(page.getByRole('region', { name: 'Check before publishing' })).toContainText('sent to the Owner for approval');
  await page.getByRole('button', { name: 'Send 2 prices for approval' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sent 2 prices for approval.' })).toBeVisible();
  // Nothing changed yet.
  const [waiting] = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.id, sizes[0]!.id));
  expect(waiting).toMatchObject({ priceFinalPaise: 80000 });

  const theirs = await openBrowser();
  await signIn(theirs, owner);
  await theirs.waitForLoadState('networkidle');
  for (const name of ['One', 'Two']) await theirs.getByRole('checkbox', { name: new RegExp(`Tick Bulk ring ${name} ${tag}`) }).check();
  await expect(theirs.getByRole('button', { name: /^Approve ticked prices \(2\)$/ })).toBeEnabled();
  await theirs.getByRole('button', { name: /^Approve ticked prices \(2\)$/ }).click();
  await expect(theirs.getByRole('status').filter({ hasText: 'Approved 2 requests.' })).toBeVisible();
  for (const size of sizes) {
    const [after] = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.id, size.id));
    expect(after).toMatchObject({ priceFinalPaise: 88000 });
  }
});
