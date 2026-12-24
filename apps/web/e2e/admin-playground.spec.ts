/** The playground works wholly in the browser and keeps its practice on the device until sign-out. */
import { catalogProducts, catalogProductSizes, sessions, silverCategories } from '@argiva/db';
import type { Page, Request } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { accessible, enterCode, expect, forgetCodeTries, heading, menuLink, signIn, test, signOut } from './admin-fixtures';
import { addOwnPerson, codeFor } from './test-people';
import { shopCategory } from './product-seed';

test('practising sends nothing to the server and survives a reload', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const real = `Copied for practice ${owner.id.slice(0, 8)}`;
  const [category] = await db
    .insert(silverCategories)
    .values({ name: real, ratePaisePerGram: 12300, purity: '92.5', finish: 'plain', lines: [] })
    .returning();

  // Everything the browser sends, from before sign-in.
  const requests: Request[] = [];
  page.context().on('request', (request) => requests.push(request));
  const changing = (from: number) =>
    requests
      .slice(from)
      .filter((request) => !['GET', 'HEAD'].includes(request.method()))
      .map((request) => `${request.method()} ${request.url()}`);

  await signIn(page, owner);
  // The watcher does see requests that send something: signing in made some.
  expect(changing(0).length).toBeGreaterThan(0);

  await page.goto('/admin/playground', { waitUntil: 'networkidle' });
  await expect(heading(page, 'Practice')).toBeVisible();
  const reset = page.getByRole('button', { name: 'Reset to the samples' });
  await expect(reset).toBeVisible();
  const loaded = requests.length;

  const sample = page.getByRole('region', { name: 'Practice 92.5', exact: true });
  const kada = page.getByRole('region', { name: 'Practice kada', exact: true });
  await expect(kada.getByTestId('new-price')).toHaveText('₹3,192');
  await sample.getByLabel('Silver rate per gram (rupees)').fill('110');
  await expect(kada.getByTestId('new-price')).toHaveText('₹3,433');
  const why = 'Silver went up ₹10 per gram, so this 24.1 g piece rose by ₹241.';
  await expect(kada.getByText(why)).toBeVisible();

  await page.getByLabel('One of your categories').selectOption({ label: real });
  await page.getByRole('button', { name: 'Copy into practice' }).click();
  const copy = page.getByRole('region', { name: real, exact: true });
  await copy.getByLabel('Silver rate per gram (rupees)').fill('200');
  await page.getByRole('checkbox', { name: /Practice kada/ }).check();
  await page.getByRole('button', { name: 'Publish ticked prices (practice)' }).click();
  await expect(kada.getByTestId('saved-price')).toHaveText('₹3,433');
  // Nothing was asked of the server while practising. Fonts and scripts, which the browser may
  // fetch whenever it first needs them, are plain files.
  const asked = requests.slice(loaded).filter((request) => !new URL(request.url()).pathname.startsWith('/_next/static/'));
  expect(asked.map((request) => request.url())).toEqual([]);

  await page.reload({ waitUntil: 'networkidle' });
  await expect(kada.getByTestId('saved-price')).toHaveText('₹3,433');
  await expect(sample.getByLabel('Silver rate per gram (rupees)')).toHaveValue('110');
  await expect(copy.getByLabel('Silver rate per gram (rupees)')).toHaveValue('200');
  expect(changing(loaded)).toEqual([]);

  const [unchanged] = await db.select().from(silverCategories).where(eq(silverCategories.id, category!.id));
  expect(unchanged).toEqual(category);
});

test('a real product is copied into practice and practised on, changing and sending nothing real', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const tag = `${owner.id.slice(0, 8)}-${Date.now() % 100000}`;
  const category = await shopCategory(db);
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name: `Copied ring ${tag}`,
      code: `CR-${tag}`.toUpperCase(),
      categoryId: category.id,
      tracking: 'count',
      method: 'piece_rate',
      purity: '92.5',
      purityVerified: false,
      finish: 'plain',
    })
    .returning();
  await db.insert(catalogProductSizes).values({ productId: product!.id, sizeValueId: null, quantity: 4 });
  const requests: Request[] = [];
  page.context().on('request', (request) => requests.push(request));
  await signIn(page, owner);

  await page.goto(`/admin/products/${product!.id}/price`, { waitUntil: 'networkidle' });
  let loaded = requests.length;
  const changing = () => requests.slice(loaded).filter((request) => !['GET', 'HEAD'].includes(request.method()));
  await page.getByRole('button', { name: 'Try in Practice' }).click();
  await expect(page.getByText(/Nothing real was changed/)).toBeVisible();
  expect(changing()).toEqual([]);

  await page.getByRole('link', { name: 'Open practice products' }).click();
  await expect(heading(page, 'Practice')).toBeVisible();
  await page.waitForLoadState('networkidle');
  loaded = requests.length;
  await page.getByRole('link', { name: `Copied ring ${tag}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Copied ring ${tag}` })).toBeVisible();
  // No address on the screen leads to the real product.
  expect(await page.getByRole('tabpanel', { name: 'Products' }).locator(`a[href^="/admin/products"]`).evaluateAll((links) => links.map((link) => link.getAttribute('href')))).not.toContainEqual(
    expect.stringContaining('/admin/products/'),
  );
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('dialog', { name: 'More actions' }).getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText(/^Practice: Archived/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText(/^Practice: Put back/).first()).toBeVisible();
  // Nothing was asked of the server while practising, plain files aside.
  const asked = requests.slice(loaded).filter((request) => !new URL(request.url()).pathname.startsWith('/_next/static/'));
  expect(asked.map((request) => request.url())).toEqual([]);

  const [size] = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, product!.id));
  expect(size).toMatchObject({ quantity: 4, priceFinalPaise: null });
  const [real] = await db.select().from(catalogProducts).where(eq(catalogProducts.id, product!.id));
  expect(real!.state).toBe('draft');
});

test('practising prices, Quick add and the preview works on a phone and a computer and sends nothing', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const requests: Request[] = [];
  page.context().on('request', (request) => requests.push(request));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page, owner);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/admin/playground?tab=products&view=prices', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Practice prices' })).toBeVisible();
  await expect(page.getByText('Every price is up to date.')).toBeVisible();
  await accessible(page);
  const loaded = requests.length;

  // Change the practice rate where the screen says to, then review and publish.
  await page.getByRole('button', { name: 'Open Silver and settings' }).click();
  const category = page.locator('details').filter({ hasText: 'Change “Practice 92.5”' });
  await category.getByText('Change “Practice 92.5”').click();
  await category.getByLabel('Silver rate per gram (rupees)').fill('120');
  await category.getByRole('button', { name: 'Save category' }).click();
  await expect(page.getByText('Saved. Saved prices do not change by themselves.').first()).toBeVisible();
  await page.getByRole('navigation', { name: 'Practice products' }).getByRole('link', { name: 'Prices', exact: true }).click();
  const row = page.getByRole('row', { name: /Practice kada/ });
  await expect(row.getByRole('checkbox')).toBeChecked();
  await accessible(page);
  await page.getByRole('button', { name: 'Publish 1 ticked price' }).click();
  await accessible(page);
  await page.getByRole('button', { name: 'Publish 1 price' }).click();
  await expect(page.getByText('Saved 1 price. They apply now.')).toBeVisible();
  await expect(page.getByText('Every price is up to date.')).toBeVisible();

  // Quick add on a phone, then its product's page and preview on a computer.
  await page.getByRole('navigation', { name: 'Practice products' }).getByRole('link', { name: 'Products' }).click();
  await accessible(page);
  await page.getByRole('link', { name: 'Add product' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a product' });
  await sheet.getByLabel('Name').fill('Practice anklet');
  await sheet.getByLabel('Category').selectOption({ label: 'Practice toe rings' });
  await sheet.getByLabel('Silver').selectOption('92.5|plain');
  await sheet.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.getByText('Practice: Saved Practice anklet as a draft.')).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('link', { name: 'Practice anklet' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Practice anklet' })).toBeVisible();
  await accessible(page);
  const opening = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
  const preview = await opening;
  await expect(preview.getByText('Preview. Practice only. Customers never see this.')).toBeVisible();
  await expect(preview.frameLocator('iframe').getByRole('heading', { name: 'Practice anklet' })).toBeVisible();
  await preview.close();
  // Back returns to the list, and a reload keeps the place.
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Practice anklet' })).toBeVisible();
  await page.goForward();
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Practice anklet' })).toBeVisible();

  const changing = requests.slice(loaded).filter((request) => !['GET', 'HEAD'].includes(request.method()));
  expect(changing.map((request) => `${request.method()} ${request.url()}`)).toEqual([]);
});

const PRACTICE_KEYS = ['argiva.practice.v1', 'argiva.practice.products.v1'];
const keptPractice = (page: Page) => page.evaluate((keys) => keys.map((key) => localStorage.getItem(key) !== null), PRACTICE_KEYS);

/** Changes something on both tabs of the playground, so both kinds of practice are on the device. */
async function practise(page: Page) {
  await page.goto('/admin/playground', { waitUntil: 'networkidle' });
  const sample = page.getByRole('region', { name: 'Practice 92.5', exact: true });
  await sample.getByLabel('Silver rate per gram (rupees)').fill('110');
  await page.getByRole('tab', { name: 'Products' }).click();
  await page.getByRole('navigation', { name: 'Practice products' }).getByRole('link', { name: 'Size lists and tags' }).click();
  await page.getByLabel('Overall low-stock limit').fill('3');
  await page.getByRole('button', { name: 'Save limit' }).click();
  await expect.poll(() => keptPractice(page)).toEqual([true, true]);
}

test('signing out clears the practice on the device, also in a tab left open', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  await practise(page);
  const left = await page.context().newPage();
  await left.goto('/admin/playground', { waitUntil: 'networkidle' });
  await expect(left.getByRole('button', { name: 'Reset to the samples' })).toBeVisible();

  await signOut(page);
  await expect(heading(page, 'Sign in')).toBeVisible();
  expect(await keptPractice(page)).toEqual([false, false]);
  const tried = await page.evaluate(
    (id) => [localStorage.getItem(`argiva.practice.tried.${id}`), localStorage.getItem(`argiva.practice.products.tried.${id}`)],
    owner.id,
  );
  expect(tried).toEqual(['yes', 'yes']);

  await expect(left.getByRole('alert').filter({ hasText: 'Practice on this device was cleared' })).toBeVisible();
  await expect(left.getByRole('tab')).toHaveCount(0);
  expect(await keptPractice(left)).toEqual([false, false]);
  await left.getByRole('button', { name: 'Reload this page' }).click();
  await expect(heading(left, 'Sign in')).toBeVisible();
});

test('signing out and back in in the same tab leaves practice working', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  // Moves between pages by their links only, so the page's scripts live on through the sign-out.
  await (await menuLink(page, 'Practice')).click();
  const sample = page.getByRole('region', { name: 'Practice 92.5', exact: true });
  await sample.getByLabel('Silver rate per gram (rupees)').fill('110');
  await expect.poll(() => keptPractice(page)).toEqual([true, false]);

  await signOut(page);
  await expect(heading(page, 'Sign in')).toBeVisible();
  expect(await keptPractice(page)).toEqual([false, false]);
  await forgetCodeTries(db, owner.id);
  // Signs in on the screen sign-out led to. (The sign-in form itself loads the next page afresh, so
  // the soft-navigation case is covered by the unit test in clear-practice.test.tsx.)
  await page.getByLabel('Email', { exact: true }).fill(owner.email);
  await page.getByLabel('Password', { exact: true }).fill(owner.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/code$/);
  await enterCode(page, await codeFor(owner.secret!));
  await expect(heading(page, 'Today')).toBeVisible();
  await (await menuLink(page, 'Practice')).click();
  await expect(page.getByRole('region', { name: 'Practice 92.5', exact: true }).getByLabel('Silver rate per gram (rupees)')).toHaveValue('100');
  await page.getByRole('region', { name: 'Practice 92.5', exact: true }).getByLabel('Silver rate per gram (rupees)').fill('120');
  await expect(page.getByText(/was cleared/)).toHaveCount(0);
  await expect.poll(() => keptPractice(page)).toEqual([true, false]);
});

test('practice is cleared when a session ended by itself and the sign-in page is reached', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  await practise(page);
  // A signed-in person who opens the sign-in address is moved on, and keeps their practice.
  await page.goto('/admin/sign-in');
  await expect(heading(page, 'Today')).toBeVisible();
  expect(await keptPractice(page)).toEqual([true, true]);

  // The same end as running out, deactivation or a reset: the session is gone on the server.
  await db.delete(sessions).where(eq(sessions.userId, owner.id));
  await page.goto('/admin/playground');
  await expect(heading(page, 'Sign in')).toBeVisible();
  await expect.poll(() => keptPractice(page)).toEqual([false, false]);
});

test('an offer is made in Practice, and the list and the preview show it', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  await page.goto('/admin/playground?tab=products', { waitUntil: 'networkidle' });
  const requests: Request[] = [];
  page.context().on('request', (request) => requests.push(request));

  await page.getByRole('link', { name: 'Practice toe ring' }).click();
  await page.getByText('More details', { exact: true }).click();
  await page.getByRole('link', { name: 'Offers and charges' }).click();
  await expect(page.getByRole('heading', { name: 'Offer for the whole product' })).toBeVisible();
  await page.getByText('Add an offer for Practice toe ring').click();
  await page.getByLabel('Percentage off every size and piece of Practice toe ring').fill('10');
  await page.getByRole('button', { name: 'Save offer for Practice toe ring' }).click();
  await expect(page.getByText('Practice: Saved. The change applies now.').first()).toBeVisible();
  await accessible(page);
  if (process.env.SHOTS_DIR) {
    const width = test.info().project.name === 'phone' ? 390 : 1440;
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/practice-offers-${width}.png`, fullPage: true });
  }

  await page.getByRole('link', { name: 'Back to the product' }).click();
  const opening = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
  const preview = await opening;
  // The shop's own price parts: the normal price struck through.
  await expect(preview.frameLocator('iframe').locator('s').first()).toContainText('Was ');
  await preview.close();
  await page.getByRole('navigation', { name: 'Practice products' }).getByRole('link', { name: 'Products' }).click();
  await expect(page.getByText(/10% off/).filter({ visible: true }).first()).toBeVisible();

  const changing = requests.filter((request) => !['GET', 'HEAD'].includes(request.method()));
  expect(changing.map((request) => `${request.method()} ${request.url()}`)).toEqual([]);
});
