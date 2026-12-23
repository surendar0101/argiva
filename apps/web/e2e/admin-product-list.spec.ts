/** The staff product list: finding by code, more rows and coming back to them, and a phone's width. */
import { catalogProducts } from '@argiva/db';
import { randomBytes } from 'node:crypto';
import { expect, heading, signIn, test } from './admin-fixtures';
import { shopCategory } from './product-seed';
import { addOwnPerson, type TestDatabase } from './test-people';

const newTag = () => randomBytes(4).toString('hex');

/** `count` drafts with their own tag, numbered so that "Name A–Z" keeps them in order. */
async function addDrafts(db: TestDatabase, tag: string, count: number) {
  const category = await shopCategory(db);
  return db
    .insert(catalogProducts)
    .values(
      Array.from({ length: count }, (_, index) => ({
        name: `Listed ${tag} ${String(index + 1).padStart(3, '0')}`,
        code: `LS-${tag}-${index + 1}`.toUpperCase(),
        categoryId: category.id,
        tracking: 'count' as const,
        method: 'piece_rate' as const,
        purity: '92.5' as const,
        finish: 'plain' as const,
      })),
    )
    .returning();
}

test('a typed code and Enter opens the product; an unknown code offers to add it', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const tag = newTag();
  const [product] = await addDrafts(db, tag, 1);
  await signIn(page, owner);
  await page.goto('/admin/products', { waitUntil: 'networkidle' });
  const search = page.getByRole('searchbox', { name: 'Search name or code' });

  await search.fill(product!.code.toLowerCase());
  await search.press('Enter');
  await expect(heading(page, product!.name)).toBeVisible();

  await page.goto('/admin/products', { waitUntil: 'networkidle' });
  // A code nobody has: two letters and six digits.
  const unknown = `QZ-${Date.now() % 1000000}`;
  await search.fill(unknown);
  await expect(page.getByText(`No product with code ${unknown}.`)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`q=${unknown}`));
  await expect(search).toBeFocused();
  await expect(page.getByRole('link', { name: 'Add it' })).toHaveAttribute('href', `/admin/products/new?code=${unknown}`);
});

test('more rows are added, and coming back shows the same rows and place', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const tag = newTag();
  const products = await addDrafts(db, tag, 60);
  await signIn(page, owner);
  await page.goto(`/admin/products?q=${tag}&sort=name`, { waitUntil: 'networkidle' });
  const rows = page.getByRole('row').filter({ hasText: tag.toUpperCase() });
  await expect(rows).toHaveCount(50);
  await expect(page.getByText('50 of 60 shown')).toBeVisible();
  await page.getByRole('button', { name: 'Show 50 more' }).click();
  await expect(rows).toHaveCount(60);

  const link = page.getByRole('link', { name: products[57]!.name, exact: true });
  await link.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await link.click();
  await expect(heading(page, products[57]!.name)).toBeVisible();
  await page.goBack();

  await expect(rows).toHaveCount(60);
  await expect(page.locator('tr[data-marked]')).toContainText(products[57]!.name);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 60);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(before + 60);
});

test('the filter sheet copes with a failed count, and nothing scrolls sideways', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const tag = newTag();
  await addDrafts(db, tag, 2);
  await db.insert(catalogProducts).values({
    name: `Listed ${tag} with a very long name that goes on and on past the edge of any phone screen`,
    code: `LONG-${tag}-WITHOUT-ANY-SPACE-IN-IT`.toUpperCase(),
    categoryId: (await shopCategory(db)).id,
    tracking: 'count',
    method: 'piece_rate',
    purity: '92.5',
    finish: 'plain',
  });
  await signIn(page, owner);
  await page.goto(`/admin/products?q=${tag}`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('row').filter({ hasText: tag.toUpperCase() })).toHaveCount(3);
  await expect(page.getByRole('link', { name: /^Drafts 3/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // Counts are asked for again by the filter sheet; that request fails here.
  await page.route('**/admin/products**', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await page.getByRole('button', { name: /^(More ▾|Filters)/ }).click();
  await expect(page.getByRole('button', { name: 'Show products' })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: tag.toUpperCase() })).toHaveCount(3);
});
