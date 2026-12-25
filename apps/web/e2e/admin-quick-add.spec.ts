/** Quick add in a real browser: Home to published, a photo that fails, a double tap, and pictures of the sheet. */
import { catalogPhotos, catalogProducts, silverCategories, sizeLists, sizeValues } from '@argiva/db';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { accessible, expect, menuLink, signIn, test } from './admin-fixtures';
import { shopCategory } from './product-seed';
import { addOwnPerson, type TestDatabase } from './test-people';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

const SHOTS = process.env.SHOTS;
/** Pictures are kept with SHOTS=<folder>, else with the test's own results. */
const at = (info: TestInfo, name: string) => (SHOTS ? `${SHOTS}/${name}.png` : info.outputPath(`${name}.png`));
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Add a product' });
const picture = async () => ({
  name: 'ring.jpg',
  mimeType: 'image/jpeg',
  buffer: await sharp({ create: { width: 900, height: 900, channels: 3, background: { r: 150, g: 155, b: 160 } } }).jpeg().toBuffer(),
});

async function start(page: Page, db: TestDatabase) {
  const owner = await addOwnPerson(db, 'owner');
  const tag = `${owner.id.slice(0, 8)}-${Date.now() % 100000}`;
  const category = await shopCategory(db);
  const [silver] = await db
    .insert(silverCategories)
    .values({ name: `92.5% plain ${tag}`, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines: [] })
    .returning();
  // The product the care text is taken from.
  await db.insert(catalogProducts).values({
    name: `Care source ${tag}`,
    code: `CS-${tag}`.toUpperCase(),
    categoryId: category.id,
    tracking: 'count',
    method: 'calculator',
    silverCategoryId: silver!.id,
    careInstructions: 'Wipe with a soft cloth.',
  });
  await signIn(page, owner);
  return { tag, category, silver: silver!, name: `Quick ring ${tag}` };
}

/** Everything typed: a photo, the name, the category, the silver, the price and the description. */
async function fill(page: Page, made: Awaited<ReturnType<typeof start>>) {
  const form = sheet(page);
  await form.getByLabel('Choose').setInputFiles(await picture());
  await form.getByLabel('Name', { exact: true }).fill(made.name);
  await form.getByLabel('Category', { exact: true }).selectOption(made.category.id);
  await form.getByLabel('Silver', { exact: true }).selectOption('92.5|plain');
  await form.getByLabel('Price', { exact: true }).fill('1240');
  await form.getByLabel('Description', { exact: true }).fill('A plain toe ring.');
  await expect(form.getByLabel('Code', { exact: true })).not.toHaveValue('');
  await expect(form.getByText(/^From .*Check it\.$/)).toBeVisible();
}

/** Presses a button of the sheet. Tests run side by side, so another may take the filled-in code first. */
async function save(page: Page, name: 'Save and publish' | 'Save as draft', then: Locator, twice = false) {
  const button = sheet(page).getByRole('button', { name });
  const taken = sheet(page).getByText(/^That code was just taken/);
  for (;;) {
    if (twice) await button.dblclick();
    else await button.click();
    await expect(then.or(taken).first()).toBeVisible({ timeout: 30_000 });
    if (!(await taken.isVisible())) return;
  }
}

const rows = (db: TestDatabase, name: string) => db.select().from(catalogProducts).where(eq(catalogProducts.name, name));

test('Home to published', async ({ page, db }, testInfo) => {
  test.slow();
  const made = await start(page, db);
  await page.locator('a[href="/admin/products/new"]:visible').first().click();
  await expect(sheet(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  await fill(page, made);
  await save(page, 'Save and publish', page.getByText(`Published ${made.name}.`));
  await page.screenshot({ path: at(testInfo, `6-published-light-${testInfo.project.name === 'phone' ? 390 : 1440}`) });
  await expect(page).toHaveURL(/\/admin\/products$/);
  await expect(sheet(page)).toBeHidden();
  const [saved] = await rows(db, made.name);
  expect(saved).toMatchObject({ state: 'published', method: 'piece_rate', purity: '92.5', finish: 'plain', careInstructions: 'Wipe with a soft cloth.' });
  // Undo, where it was said: a draft again.
  await accessible(page);
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText(`${made.name} is a draft again.`)).toBeVisible({ timeout: 30_000 });
  expect((await rows(db, made.name))[0]).toMatchObject({ state: 'draft' });
  // Add again gives a new, empty sheet.
  await page.locator('a[href="/admin/products/new"]:visible').first().click();
  await expect(sheet(page).getByLabel('Name', { exact: true })).toHaveValue('');
});

test('what was published in the shop is not offered for Undo in Practice', async ({ page, db }) => {
  test.slow();
  const made = await start(page, db);
  await page.locator('a[href="/admin/products/new"]:visible').first().click();
  await page.waitForLoadState('networkidle');
  await fill(page, made);
  await save(page, 'Save and publish', page.getByText(`Published ${made.name}.`));
  // Gone there by the menu: a page loaded afresh would have forgotten the message by itself.
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  await (await menuLink(page, 'Practice')).click();
  await page.getByRole('tab', { name: 'Products' }).click();
  await expect(page.getByRole('link', { name: 'Practice toe ring' })).toBeVisible();
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
  await expect(page.getByTestId('undo-toast')).toHaveCount(0);
  await expect(page.getByText(`Published ${made.name}.`)).toHaveCount(0);
  expect((await rows(db, made.name))[0]).toMatchObject({ state: 'published' });
});

test('a photo that fails leaves a draft, and Try again publishes it', async ({ page, db }, testInfo) => {
  test.slow();
  const made = await start(page, db);
  await page.goto('/admin/products/new', { waitUntil: 'networkidle' });
  await fill(page, made);
  await page.route('**/admin/photo-files/pending/**', (route) => route.abort());
  await save(page, 'Save and publish', sheet(page).getByText(/^Saved as a draft\. 1 photo did not upload/));
  await accessible(page);
  await page.screenshot({ path: at(testInfo, `7-photo-failed-light-${testInfo.project.name === 'phone' ? 390 : 1440}`) });
  expect((await rows(db, made.name))[0]).toMatchObject({ state: 'draft' });
  await page.unroute('**/admin/photo-files/pending/**');
  await sheet(page).getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(`Published ${made.name}.`)).toBeVisible({ timeout: 30_000 });
  const [saved] = await rows(db, made.name);
  expect(saved).toMatchObject({ state: 'published' });
  expect(await db.select().from(catalogPhotos).where(eq(catalogPhotos.productId, saved!.id))).toHaveLength(1);
});

test('a double tap makes one product, and Back asks before anything is lost', async ({ page, db }) => {
  test.slow();
  const made = await start(page, db);
  await page.locator('a[href="/admin/products/new"]:visible').first().click();
  await page.waitForLoadState('networkidle');
  await fill(page, made);
  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Keep this as a draft?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(sheet(page).getByLabel('Name', { exact: true })).toHaveValue(made.name);
  await save(page, 'Save as draft', page.getByText(`Saved ${made.name} as a draft.`), true);
  await expect(page).toHaveURL(/\/admin\/products$/);
  expect(await rows(db, made.name)).toHaveLength(1);
});

test('pictures of the sheet', async ({ page, db }, testInfo) => {
  test.slow();
  const phone = testInfo.project.name === 'phone';
  const width = phone ? 390 : 1280;
  if (!phone) await page.setViewportSize({ width, height: 800 });
  const made = await start(page, db);
  const [list] = await db.insert(sizeLists).values({ name: `Sizes ${made.tag}` }).returning();
  await db.insert(sizeValues).values(['12', '14', '16'].map((label, position) => ({ listId: list!.id, label, position })));
  for (const mode of ['light', 'dark']) {
    await page.evaluate((value) => localStorage.setItem('argiva.admin.mode', value), mode);
    await page.goto('/admin/products/new', { waitUntil: 'networkidle' });
    const shot = async (name: string) => {
      await page.mouse.move(0, 0);
      await page.screenshot({ path: at(testInfo, `${name}-${mode}-${width}`) });
    };
    await shot('1-empty');
    await fill(page, made);
    await sheet(page).evaluate((element) => element.scrollTo(0, 0));
    await shot('2-filled');
    await sheet(page).getByText('More details').click();
    await sheet(page).getByRole('button', { name: 'Work it out from the weight' }).click();
    await sheet(page).getByLabel('Silver', { exact: true }).selectOption(made.silver.id);
    await sheet(page).getByLabel('Weight (g)').fill('12');
    await sheet(page).evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await shot('3-more');
    await sheet(page).getByRole('button', { name: `Sizes ${made.tag}` }).click();
    for (const size of ['12', '14']) await sheet(page).getByRole('checkbox', { name: `Make size ${size}` }).check();
    await sheet(page).getByLabel('Same price for all ticked').fill('900');
    await sheet(page).getByRole('button', { name: 'Fill' }).click();
    await sheet(page).getByLabel('Weight of size 12 in grams').scrollIntoViewIfNeeded();
    await shot('4-sizes');
    await accessible(page);
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await shot('5-keep');
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page).toHaveURL(/\/admin\/products$/);
  }
});
