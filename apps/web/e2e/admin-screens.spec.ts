/** Every admin screen passes the accessibility checks and fits the window; none is advertised. */
import {
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  chargeTemplates,
  occasions,
  silverCategories,
  sizeLists,
  sizeValues,
} from '@argiva/db';
import type { Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  alertMessage,
  expect,
  heading,
  openForm,
  SENT_FOR_APPROVAL,
  sendNewCategory,
  signIn,
  signInWithoutCode,
  submitSignIn,
  test,
  violationsOn,
} from './admin-fixtures';
import { addOwnPerson } from './test-people';
import { shopCategory } from './product-seed';

// Entrance animations fade text in, which would be measured as low contrast.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

/** The pages in `src/app/admin`, and how each shows in an address here. */
const SCREENS = [
  '',
  '[...missing]',
  'categories',
  'categories/[id]',
  'categories/new',
  'categories/templates',
  'categories/templates/[id]',
  'categories/templates/new',
  'change-password',
  'code',
  'enrol',
  'help',
  'history',
  'lists',
  'playground',
  'playground/preview/products/[id]',
  'playground/preview/products/[id]/frame',
  'preview/products/[id]',
  'preview/products/[id]/frame',
  'prices',
  'products',
  'products/[id]',
  'products/[id]/check',
  'products/[id]/photos',
  'products/[id]/price',
  'products/[id]/sizes',
  'products/new',
  'settings',
  'sign-in',
  'staff',
];

test('the list of screens checked here is every admin page', () => {
  const root = fileURLToPath(new URL('../src/app/admin', import.meta.url));
  const pages = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file === 'page.tsx' || file.endsWith('/page.tsx'))
    // A route group such as "(signed-in)" is not part of the address.
    .map((file) => file.replace(/\([^)]*\)\//g, '').replace(/\/?page\.tsx$/, ''));
  expect(pages.sort()).toEqual([...SCREENS].sort());
});

/** Checks the screen now shown, once it responds and its colour changes have finished. */
async function check(page: Page, title: string) {
  await expect(heading(page, title)).toBeVisible();
  await page.waitForLoadState('networkidle');
  // A rate change also keeps "Next: check prices" off until a new rate is typed.
  await expect(page.locator('button:disabled:not([aria-disabled])').filter({ hasNotText: /Publish|Next: check prices/i })).toHaveCount(0);
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
  });
  const violations = await violationsOn(page);
  expect(
    violations.map((violation) => ({ rule: violation.id, elements: violation.nodes.map((node) => node.target.join(' ')) })),
    title,
  ).toEqual([]);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sideways, `${title} scrolls sideways`).toBeLessThanOrEqual(0);
}

async function visit(page: Page, path: string, title: string) {
  await page.goto(path);
  await check(page, title);
}

test('the sign-in screens', async ({ page, db, openBrowser }) => {
  // Several sign-ins and many screens checked.
  test.slow();
  await visit(page, '/admin/sign-in', 'Sign in');
  await visit(page, '/admin/sign-in?problem=google', 'Sign in');
  await submitSignIn(page, 'nobody@e2e.argiva.test', 'e2e-only-no-such-password');
  await expect(alertMessage(page)).toBeVisible();
  await check(page, 'Sign in');

  const newcomer = await addOwnPerson(db, 'manager', { authenticator: false, temporary: true });
  const theirs = await openBrowser();
  await submitSignIn(theirs, newcomer.email, newcomer.password);
  await expect(theirs).toHaveURL(/change-password$/);
  await check(theirs, 'Choose a new password');

  const starting = await addOwnPerson(db, 'owner', { authenticator: false });
  const setUp = await openBrowser();
  await submitSignIn(setUp, starting.email, starting.password);
  await expect(setUp).toHaveURL(/enrol$/);
  await check(setUp, 'Set up your authenticator');
  await setUp.getByLabel('Your password').fill(starting.password);
  await setUp.getByRole('button', { name: 'Continue' }).click();
  await expect(setUp.getByRole('img', { name: /QR code/ })).toBeVisible();
  await check(setUp, 'Set up your authenticator');

  const returning = await addOwnPerson(db, 'owner');
  const code = await openBrowser();
  await signInWithoutCode(code, returning);
  await check(code, 'Enter your code');
});

test("the Owner's screens", async ({ page, db, openBrowser }) => {
  // Several sign-ins and many screens checked.
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  const tag = owner.id.slice(0, 8);
  const lines = [{ id: 'm', name: 'Making charge', basis: 'per_gram' as const, value: 2000, customerVisible: true }];
  const [category] = await db
    .insert(silverCategories)
    .values({ name: `Shown ${tag}`, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines })
    .returning();
  const [template] = await db.insert(chargeTemplates).values({ name: `Shown charges ${tag}`, lines }).returning();

  // Something waiting, so Home shows a request.
  const asking = await openBrowser();
  await signIn(asking, manager);
  await sendNewCategory(asking, `Waiting ${tag}`);
  await expect(asking.getByRole('status').filter({ hasText: SENT_FOR_APPROVAL })).toBeVisible();
  await check(asking, 'Add a category');

  await signIn(page, owner);
  await check(page, 'Today');
  await visit(page, '/admin/categories', 'Categories');
  await visit(page, `/admin/categories/${category!.id}`, category!.name);
  await visit(page, '/admin/categories/new', 'Add a category');
  await visit(page, '/admin/categories/templates', 'Charge templates');
  await visit(page, `/admin/categories/templates/${template!.id}`, template!.name);
  await visit(page, '/admin/categories/templates/new', 'Add a template');
  await visit(page, '/admin/prices', 'Prices');
  await visit(page, '/admin/prices?tab=many', 'Prices');
  await visit(page, '/admin/settings', 'Settings');
  await visit(page, '/admin/playground', 'Practice');
  // Every view of practice products.
  await visit(page, '/admin/playground?tab=products', 'Practice');
  await page.getByText(/can and cannot do$/).click();
  const views = page.getByRole('navigation', { name: 'Practice products' });
  const follow = async (name: string | RegExp, within = views) => {
    await within.getByRole('link', { name }).first().click();
    await check(page, 'Practice');
  };
  await follow('Practice kada', page.getByRole('tabpanel', { name: 'Products' }));
  const preview = `/admin/playground${new URL(page.url()).hash.replace('#', '/preview')}`;
  await follow('Size lists and tags');
  await follow('Silver and settings');
  await page.getByText('Add a practice silver category').click();
  await check(page, 'Practice');
  await follow(/^Approvals/);
  await follow('Products');
  await page.getByRole('tabpanel', { name: 'Products' }).getByRole('link', { name: 'Add product' }).click();
  await expect(page.getByRole('dialog', { name: 'Add a product' })).toBeVisible();
  await visit(page, preview, 'Preview');
  await visit(page, '/admin/help', 'Help');
  await visit(page, '/admin/history', 'History');
  await openForm(page, '/admin/staff', 'Add person');
  await check(page, 'People');
  await visit(page, '/admin/no-such-page', 'Page not found');
});

test('the product and list screens', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const tag = owner.id.slice(0, 8);
  const category = await shopCategory(db);
  const lines = [{ id: 'm', name: 'Making charge', basis: 'per_gram' as const, value: 2000, customerVisible: true }];
  const [silver] = await db
    .insert(silverCategories)
    .values({ name: `For products ${tag}`, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines })
    .returning();
  const [list] = await db.insert(sizeLists).values({ name: `Sizes ${tag}` }).returning();
  const [value] = await db.insert(sizeValues).values({ listId: list!.id, label: '12', position: 0 }).returning();
  await db.insert(occasions).values({ name: `Occasion ${tag}` });
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name: `Shown kada ${tag}`,
      code: `SK-${tag}`.toUpperCase(),
      categoryId: category.id,
      tracking: 'piece',
      method: 'calculator',
      silverCategoryId: silver!.id,
      sizeListId: list!.id,
    })
    .returning();
  const [size] = await db.insert(catalogProductSizes).values({ productId: product!.id, sizeValueId: value!.id }).returning();
  await db
    .insert(catalogPieces)
    .values({ productId: product!.id, sizeId: size!.id, code: `${product!.code}-1`, weightCentigrams: 1000, state: 'waiting_price' });

  await signIn(page, owner);
  // With this product, Home has a draft, something waiting for a price and low stock.
  await check(page, 'Today');
  await visit(page, '/admin/lists', 'Size lists and tags');
  await visit(page, '/admin/products', 'Products');
  await visit(page, '/admin/products/new', 'Products');
  await expect(page.getByRole('dialog', { name: 'Add a product' }).getByLabel('Silver', { exact: true })).toBeVisible();
  for (const step of ['', '/photos', '/sizes', '/price']) {
    await visit(page, `/admin/products/${product!.id}${step}`, product!.name);
  }
  // The preview: its band page, and the shop's page in the frame on it. The checks of the band page
  // go into the frame too.
  const band = `/admin/preview/products/${product!.id}`;
  await visit(page, band, 'Preview');
  const shop = page.frameLocator('iframe[title="The shop page in this preview"]');
  await expect(shop.getByRole('heading', { level: 1, name: product!.name, exact: true })).toBeVisible();
  await check(page, 'Preview');
  // The frame's address cannot be a page of its own: the browser is sent to the band page (proxy.ts).
  await page.goto(`${band}/frame`);
  await expect(page).toHaveURL(new RegExp(`${band}$`));
  // So "scrolls sideways" is asked of the frame's own document, which the band page's check does not reach.
  await expect(shop.getByRole('heading', { level: 1, name: product!.name, exact: true })).toBeVisible();
  const framed = page.frames().find((one) => one.url().includes(`${band}/frame`))!;
  expect(await framed.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  // The parts that start folded away.
  await page.goto(`/admin/products/${product!.id}/price`);
  await page.getByText(`Charges for ${product!.code}-1 only`).click();
  await check(page, product!.name);
});

test('what other roles see: a waiting request, read-only pages and a refusal', async ({ page, db }) => {
  const editor = await addOwnPerson(db, 'catalog_editor');
  const [category] = await db
    .insert(silverCategories)
    .values({ name: `Read only ${editor.id.slice(0, 8)}`, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines: [] })
    .returning();
  await signIn(page, editor);
  await check(page, 'Today');
  await visit(page, `/admin/categories/${category!.id}`, category!.name);
  await visit(page, '/admin/staff', 'You cannot open this page');
  await visit(page, '/admin/history', 'You cannot open this page');
});

test('product screens with a price waiting, and as a Catalog Editor sees a live product', async ({
  page,
  db,
  openBrowser,
}) => {
  test.slow();
  const manager = await addOwnPerson(db, 'manager');
  const owner = await addOwnPerson(db, 'owner');
  const editor = await addOwnPerson(db, 'catalog_editor');
  const tag = manager.id.slice(0, 8);
  const category = await shopCategory(db);
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name: `Waiting ring ${tag}`,
      code: `WR-${tag}`.toUpperCase(),
      categoryId: category.id,
      tracking: 'count',
      method: 'piece_rate',
      purity: '92.5',
      finish: 'plain',
    })
    .returning();
  await db.insert(catalogProductSizes).values({ productId: product!.id, quantity: 2 });
  const path = `/admin/products/${product!.id}`;

  await signIn(page, manager);
  await visit(page, `${path}/price`, product!.name);
  await page.getByLabel('Price of One size in rupees, before GST').fill('450');
  await page.getByRole('button', { name: 'Send price for One size for approval' }).click();
  await expect(page.getByRole('status').filter({ hasText: SENT_FOR_APPROVAL })).toBeVisible();
  await check(page, product!.name);

  const theirs = await openBrowser();
  await theirs.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(theirs, owner);
  await expect(theirs.getByRole('listitem').filter({ hasText: `Product code ${product!.code}` })).toBeVisible();
  await check(theirs, 'Today');
  await visit(theirs, `${path}/price`, product!.name);

  await db.update(catalogProducts).set({ state: 'published' }).where(eq(catalogProducts.id, product!.id));
  const reading = await openBrowser();
  await reading.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(reading, editor);
  for (const step of ['', '/sizes', '/price']) await visit(reading, `${path}${step}`, product!.name);
});

test('the price step with offer forms open, a saved offer, and as a Catalog Editor sees it', async ({ page, db, openBrowser }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const editor = await addOwnPerson(db, 'catalog_editor');
  const tag = owner.id.slice(0, 8);
  const category = await shopCategory(db);
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name: `Offer ring ${tag}`,
      code: `OR-${tag}`.toUpperCase(),
      categoryId: category.id,
      tracking: 'count',
      method: 'piece_rate',
      purity: '92.5',
      finish: 'plain',
    })
    .returning();
  await db.insert(catalogProductSizes).values({
    productId: product!.id,
    quantity: 2,
    priceBeforeGstPaise: 80000,
    priceFinalPaise: 80000,
    priceHandSet: false,
    priceInput: {
      method: 'piece_rate',
      typedPricePaise: 80000,
      rounding: { stepPaise: 100, mode: 'nearest' },
      gst: { enabled: false, rateBasisPoints: 300 },
    },
  });
  const path = `/admin/products/${product!.id}/price`;

  await signIn(page, owner);
  await visit(page, path, product!.name);
  // The disclosures start closed; open the whole product's and the size's.
  for (const summary of await page.locator('summary').filter({ hasText: 'Add an offer' }).all()) await summary.click();
  await check(page, product!.name);

  await page.getByLabel('Offer price of One size in rupees, before GST').fill('700');
  await page.getByLabel('Offer on One size ends on (optional)').fill('2099-12-31');
  await page.getByRole('button', { name: 'Save offer for One size' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved. The change applies now.' })).toBeVisible();
  await expect(page.getByText('Runs until 31 December 2099')).toBeVisible();
  await expect(page.getByText(/Customers will see/)).toContainText('₹700');
  await check(page, product!.name);

  await page.locator('summary').filter({ hasText: 'Change the offer' }).first().click();
  await check(page, product!.name);

  await visit(page, '/admin/products', 'Products');
  await expect(page.getByRole('row').filter({ hasText: product!.name }).getByText(/On offer|off till/).filter({ visible: true })).toHaveCount(1);

  const reading = await openBrowser();
  await reading.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(reading, editor);
  await visit(reading, path, product!.name);
  await expect(reading.getByText('Add an offer')).toHaveCount(0);
  await expect(reading.getByText('Runs until 31 December 2099')).toBeVisible();
});

test('admin pages are not in the sitemap, and search engines are told to stay out', async ({ page, request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  // The sitemap does list pages.
  expect(sitemap).toContain('/collections');
  expect(sitemap).not.toContain('/admin');
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /admin');
  await page.goto('/admin/sign-in');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});
