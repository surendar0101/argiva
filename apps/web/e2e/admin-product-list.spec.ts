/** The staff product list: finding by code, more rows and coming back to them, and a phone's width. */
import { catalogProducts, catalogProductSizes } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { expect, heading, signIn, test } from './admin-fixtures';
import { seedProduct, shopCategory } from './product-seed';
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

test('a new visit shows what is new, and Back drops what has gone', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const tag = newTag();
  const [draft] = await addDrafts(db, tag, 1);
  await signIn(page, owner);
  const address = `/admin/products?q=${tag}&chip=draft`;
  await page.goto(address, { waitUntil: 'networkidle' });
  const rows = page.getByRole('row').filter({ hasText: tag.toUpperCase() });
  await page.getByRole('link', { name: draft!.name, exact: true }).click();
  await expect(heading(page, draft!.name)).toBeVisible();

  // Another is added while the product is open; the menu's link is a new visit, not Back.
  const added = `Listed ${tag} added`;
  await db.insert(catalogProducts).values({ ...draft!, id: undefined, name: added, code: `ADD-${tag}`.toUpperCase() });
  await page.getByRole('link', { name: 'Products', exact: true }).filter({ visible: true }).first().click();
  await expect(page.getByRole('link', { name: added, exact: true })).toBeVisible();

  await page.goto(address, { waitUntil: 'networkidle' });
  await expect(rows).toHaveCount(2);
  await page.getByRole('link', { name: draft!.name, exact: true }).click();
  await expect(heading(page, draft!.name)).toBeVisible();
  // It goes on sale while open, so it is no longer one of the drafts.
  await db.update(catalogProducts).set({ state: 'published', publishedAt: new Date() }).where(eq(catalogProducts.id, draft!.id));
  await page.goBack();
  await expect(page.getByRole('link', { name: added, exact: true })).toBeVisible();
  await expect(rows).toHaveCount(1);
});

test('rows are short, say low stock their own way, and only their own place opens them', async ({ page, db }, info) => {
  const phone = info.project.name === 'phone';
  const owner = await addOwnPerson(db, 'owner');
  const tag = newTag();
  const live = await seedProduct(db, { tag: `${tag}a`, createdBy: owner.id, tracking: 'count', method: 'piece_rate' });
  await db.update(catalogProducts).set({ state: 'published', publishedAt: new Date() }).where(eq(catalogProducts.id, live.product.id));
  await db.update(catalogProductSizes).set({ quantity: 1 }).where(eq(catalogProductSizes.id, live.size.id));
  const long = await seedProduct(db, { tag: `${tag}b`, createdBy: owner.id, tracking: 'count', method: 'piece_rate' });
  await db
    .update(catalogProducts)
    .set({ name: 'Chain anklet pair with a very long name that cannot fit on one line', code: `LONG-${tag}-WITHOUT-ANY-SPACE`.toUpperCase() })
    .where(eq(catalogProducts.id, long.product.id));
  await signIn(page, owner);
  await page.goto(`/admin/products?q=${tag}`, { waitUntil: 'networkidle' });
  const rows = page.getByRole('row').filter({ hasText: tag.toUpperCase() });
  await expect(rows).toHaveCount(2);
  const row = rows.filter({ hasText: live.product.name });

  // One stamp and one set of low-stock words are there, for the eye and for a screen reader alike.
  await expect(row.getByText('LIVE', { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(row.getByText(phone ? '1 left' : '1 low', { exact: true })).toBeVisible();
  await expect(row.getByText(phone ? '1 low' : '1 left', { exact: true })).toBeHidden();
  const snapshot = await row.ariaSnapshot();
  // The row's name is its cells read out in turn.
  expect(snapshot.split('\n')[0]!.match(/LIVE/g)).toHaveLength(1);
  expect(snapshot).not.toContain(phone ? '1 low' : '1 left');

  const heights = await rows.evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().height)));
  console.log(`${info.project.name} row heights`, heights);
  if (phone) {
    // A live row is two lines; a draft has a third, which says what it still needs.
    expect(Math.round((await row.boundingBox())!.height)).toBeLessThanOrEqual(66);
    for (const height of heights) expect(height).toBeLessThanOrEqual(86);
    await expect(row.getByText(/·/)).toBeHidden();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // The link stays in its own row: nothing above the table, or in another row, belongs to it.
  const under = (x: number, y: number) =>
    page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.closest('a')?.textContent ?? null, [x, y]);
  const other = (await rows.filter({ hasText: 'Chain anklet' }).boundingBox())!;
  const link = page.getByRole('link', { name: live.product.name, exact: true });
  const box = (await link.boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(46);
  expect(await under(other.x + other.width - 4, other.y + other.height / 2)).toBeNull();

  // Text can be selected without opening anything.
  const code = row.getByText(live.product.code, { exact: true });
  const at = (await code.boundingBox())!;
  await page.mouse.move(at.x + 1, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width - 1, at.y + at.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.getSelection()?.toString().length)).toBeGreaterThan(0);
  await expect(page).toHaveURL(new RegExp(`q=${tag}`));
  await page.evaluate(() => window.getSelection()?.removeAllRanges());

  if (!phone) {
    const another = page.context().waitForEvent('page');
    await link.click({ button: 'middle' });
    await (await another).close();
    await expect(page).toHaveURL(new RegExp(`q=${tag}`));
  }
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, live.product.name)).toBeVisible();
  await page.goBack();

  // Anywhere else on the row opens it too.
  const whole = (await row.boundingBox())!;
  await page.mouse.click(whole.x + whole.width - 6, whole.y + whole.height / 2);
  await expect(heading(page, live.product.name)).toBeVisible();
});

test('what was typed offline is searched for once the connection is back', async ({ page, db, context }) => {
  const owner = await addOwnPerson(db, 'owner');
  const tag = newTag();
  await addDrafts(db, tag, 1);
  await signIn(page, owner);
  await page.goto('/admin/products', { waitUntil: 'networkidle' });
  await context.setOffline(true);
  await page.getByRole('searchbox', { name: 'Search name or code' }).fill('nothing-like-this');
  await expect(page.getByRole('main').getByText('Nothing matches “nothing-like-this”.').filter({ visible: true }).last()).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Sort\.|Sort:)/ }).filter({ visible: true })).toHaveAttribute('aria-disabled', 'true');
  await context.setOffline(false);
  await expect(page).toHaveURL(/q=nothing-like-this/);
});

test('a name changed on the product page shows in the list after Back', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const tag = newTag();
  const [product] = await addDrafts(db, tag, 1);
  await signIn(page, owner);
  await page.goto(`/admin/products?q=${tag}`, { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: product!.name, exact: true }).click();
  await expect(heading(page, product!.name)).toBeVisible();
  // Saved without telling the screens already visited, so the browser still remembers the old list.
  const renamed = `Listed ${tag} renamed`;
  await db.update(catalogProducts).set({ name: renamed }).where(eq(catalogProducts.id, product!.id));
  await page.goBack();
  await expect(page.getByRole('link', { name: renamed, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: product!.name, exact: true })).toHaveCount(0);
});

test('"Back to products" returns to the same rows and place', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const tag = newTag();
  const products = await addDrafts(db, tag, 60);
  await signIn(page, owner);
  const address = `/admin/products?q=${tag}&chip=draft&sort=name`;
  await page.goto(address, { waitUntil: 'networkidle' });
  const rows = page.getByRole('row').filter({ hasText: tag.toUpperCase() });
  await page.getByRole('button', { name: 'Show 50 more' }).click();
  await expect(rows).toHaveCount(60);

  const link = page.getByRole('link', { name: products[57]!.name, exact: true });
  await link.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await link.click();
  await expect(heading(page, products[57]!.name)).toBeVisible();
  // The product page links to the steps; they link to each other as before.
  await page.getByRole('link', { name: 'Add or change photos' }).click();
  await expect(page).toHaveURL(/\/photos$/);
  await page.getByRole('navigation', { name: 'Product steps' }).getByRole('link', { name: /Price/ }).click();
  await expect(page).toHaveURL(/\/price$/);

  const back = page.getByRole('link', { name: 'Back to products' });
  await expect(back).toHaveAttribute('href', address);
  await back.click();
  await expect(rows).toHaveCount(60);
  await expect(page.locator('tr[data-marked]')).toContainText(products[57]!.name);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 60);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(before + 60);

  // A product opened straight from its address has nothing to go back to but the plain list.
  await page.goto(`/admin/products/${products[0]!.id}`, { waitUntil: 'networkidle' });
  await expect(back).toHaveAttribute('href', '/admin/products');
});

test('after a code and Enter, Back reads the list again', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const tag = newTag();
  const [product] = await addDrafts(db, tag, 1);
  await signIn(page, owner);
  await page.goto(`/admin/products?chip=draft`, { waitUntil: 'networkidle' });
  const search = page.getByRole('searchbox', { name: 'Search name or code' });
  await search.fill(product!.code);
  await search.press('Enter');
  await expect(heading(page, product!.name)).toBeVisible();
  const renamed = `Listed ${tag} renamed`;
  await db.update(catalogProducts).set({ name: renamed }).where(eq(catalogProducts.id, product!.id));
  await page.goBack();
  await expect(page.getByRole('link', { name: renamed, exact: true })).toBeVisible();
});

test('the menu gives the plain list while a chip is still loading', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await addDrafts(db, newTag(), 1);
  await signIn(page, owner);
  await page.goto('/admin/products', { waitUntil: 'networkidle' });
  // The chip's screen is slow to come.
  await page.route('**/admin/products?*chip=draft*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue().catch(() => {});
  });
  const chips = page.getByRole('group', { name: 'Show' });
  await chips.getByRole('link', { name: /^Drafts/ }).click();
  await page.getByRole('link', { name: 'Products', exact: true }).filter({ visible: true }).first().click();
  await expect(chips.locator('[aria-current]')).toHaveText(/^All/);
  await page.waitForTimeout(4000);
  await expect(chips.locator('[aria-current]')).toHaveText(/^All/);
  await expect(page).toHaveURL(/\/admin\/products$/);
});
