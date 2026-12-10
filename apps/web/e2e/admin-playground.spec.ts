/** The playground works wholly in the browser and keeps its practice on the device until sign-out. */
import { catalogProducts, catalogProductSizes, categories, sessions, silverCategories } from '@argiva/db';
import type { Page, Request } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { accessible, enterCode, expect, forgetCodeTries, heading, menuLink, signIn, test } from './admin-fixtures';
import { addOwnPerson, codeFor } from './test-people';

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
  await expect(heading(page, 'Playground (practice)')).toBeVisible();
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
  const [category] = await db.select().from(categories).limit(1);
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name: `Copied ring ${tag}`,
      code: `CR-${tag}`.toUpperCase(),
      categoryId: category!.id,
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
  await page.getByRole('button', { name: 'Try in playground' }).click();
  await expect(page.getByText(/Nothing real was changed/)).toBeVisible();
  expect(changing()).toEqual([]);

  await page.getByRole('link', { name: 'Open practice products' }).click();
  await expect(heading(page, 'Playground (practice)')).toBeVisible();
  await page.waitForLoadState('networkidle');
  loaded = requests.length;
  await page.getByRole('button', { name: `Copied ring ${tag}` }).click();
  await page.getByRole('button', { name: '3 Sizes and pieces' }).click();
  await page.getByLabel('Quantity of One size').fill('0');
  await page.getByRole('button', { name: 'Save quantity of One size' }).click();
  await expect(page.getByText('Quantity saved.')).toBeVisible();
  await page.getByRole('radio', { name: 'Manager' }).check();
  await page.getByRole('button', { name: '4 Price' }).click();
  await page.getByLabel('Price of One size in rupees, before GST').fill('450');
  await page.getByRole('button', { name: 'Send price for One size for approval' }).click();
  await expect(page.getByText(/^Sent for approval/)).toBeVisible();
  await page.getByRole('radio', { name: 'Owner' }).check();
  await page.getByRole('button', { name: /^Approvals/ }).click();
  await page.getByRole('button', { name: /^Approve the change/ }).click();
  await expect(page.getByText('Approved. The change applies now.')).toBeVisible();
  // Nothing was asked of the server while practising, plain files aside.
  const asked = requests.slice(loaded).filter((request) => !new URL(request.url()).pathname.startsWith('/_next/static/'));
  expect(asked.map((request) => request.url())).toEqual([]);

  const [size] = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, product!.id));
  expect(size).toMatchObject({ quantity: 4, priceFinalPaise: null });
});

test('practising price changes and offers works on a phone and a computer and sends nothing', async ({ page, db }) => {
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
  await page.getByRole('button', { name: 'Prices', exact: true }).click();
  const row = page.getByRole('row', { name: /Practice kada/ });
  await expect(row.getByRole('checkbox')).toBeChecked();
  await accessible(page);
  await page.getByRole('button', { name: 'Publish 1 ticked price' }).click();
  await accessible(page);
  await page.getByRole('button', { name: 'Publish 1 price' }).click();
  await expect(page.getByText('Saved 1 price. They apply now.')).toBeVisible();
  await expect(page.getByText('Every price is up to date.')).toBeVisible();

  // An offer on the price step, with its form open, on a computer.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'Products', exact: true }).click();
  await page.getByRole('button', { name: 'Practice toe ring' }).click();
  await page.getByRole('button', { name: '4 Price' }).click();
  const size = page.getByRole('listitem', { name: 'Size 12' });
  await size.getByText('Add an offer').click();
  await accessible(page);
  await size.getByLabel('Offer price of Size 12 in rupees, before GST').fill('400');
  await size.getByRole('button', { name: 'Save offer for Size 12' }).click();
  await expect(page.getByText('Saved. The change applies now.')).toBeVisible();
  await expect(size.getByText(/Customers will see/)).toContainText('₹400');
  await accessible(page);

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
  await page.getByRole('button', { name: 'Lists', exact: true }).click();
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

  await page.getByRole('button', { name: 'Sign out' }).click();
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
  await (await menuLink(page, 'Playground')).click();
  const sample = page.getByRole('region', { name: 'Practice 92.5', exact: true });
  await sample.getByLabel('Silver rate per gram (rupees)').fill('110');
  await expect.poll(() => keptPractice(page)).toEqual([true, false]);

  await page.getByRole('button', { name: 'Sign out' }).click();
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
  await expect(heading(page, 'Home')).toBeVisible();
  await (await menuLink(page, 'Playground')).click();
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
  await expect(heading(page, 'Home')).toBeVisible();
  expect(await keptPractice(page)).toEqual([true, true]);

  // The same end as running out, deactivation or a reset: the session is gone on the server.
  await db.delete(sessions).where(eq(sessions.userId, owner.id));
  await page.goto('/admin/playground');
  await expect(heading(page, 'Sign in')).toBeVisible();
  await expect.poll(() => keptPractice(page)).toEqual([false, false]);
});
