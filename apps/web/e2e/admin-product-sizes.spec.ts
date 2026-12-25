/**
 * Sizes, stock and prices on the product page in a real browser: an Editor restocks a live product,
 * a Manager asks for a price, a row someone else changed, leaving with unsaved rows, and a sign-in
 * that ends under typed rows and prices.
 */
import { catalogProducts, catalogProductSizes, sessions, sizeLists, sizeValues } from '@argiva/db';
import type { Locator, Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { accessible, expect, signIn, signOut, test } from './admin-fixtures';
import { seedProduct, type SeedKind } from './product-seed';
import { addOwnPerson, type TestDatabase, type TestPerson } from './test-people';

/** Set to a folder to have the sections photographed. */
const SHOTS = process.env.SHOTS;

async function seed(db: TestDatabase, person: TestPerson, kind: Partial<SeedKind> = {}, priced = true) {
  const tag = randomBytes(5).toString('hex');
  const { product, size, pieces } = await seedProduct(db, { tag, tracking: 'count', method: 'piece_rate', createdBy: person.id, priced, ...kind });
  return { product, size, pieces };
}

/** The same with a size list: 12 is made, 14 and 16 are not. */
async function seedSizes(db: TestDatabase, person: TestPerson) {
  const { product, size } = await seed(db, person);
  const [list] = await db.insert(sizeLists).values({ name: `Sizes ${randomBytes(5).toString('hex')}` }).returning();
  const values = await db
    .insert(sizeValues)
    .values(['12', '14', '16'].map((label, position) => ({ listId: list!.id, label, position })))
    .returning();
  await db.update(catalogProducts).set({ sizeListId: list!.id }).where(eq(catalogProducts.id, product.id));
  await db.update(catalogProductSizes).set({ sizeValueId: values[0]!.id }).where(eq(catalogProductSizes.id, size.id));
  return { product, size, values };
}

const stored = (db: TestDatabase, productId: string) =>
  db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, productId));

async function open(page: Page, id: string) {
  await page.goto(`/admin/products/${id}`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Sizes and stock' })).toBeVisible();
}

const sizes = (page: Page) => page.locator('#section-sizes');
const price = (page: Page) => page.locator('#section-price');
const box = (page: Page, name: string) => page.getByLabel(name, { exact: true });

async function looks(page: Page, name: string, project: string, what: Locator) {
  await expect(what).toBeVisible();
  const before = page.viewportSize()!;
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await accessible(page);
    if (SHOTS) {
      const width = project === 'phone' ? 390 : 1280;
      await page.setViewportSize({ width, height: project === 'phone' ? 844 : 800 });
      await what.screenshot({ path: `${SHOTS}/${name}-${width}-${scheme}.png` });
      await page.setViewportSize(before);
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('an Editor changes stock on a live product, and sees no price', async ({ page, db }, info) => {
  const editor = await addOwnPerson(db, 'catalog_editor');
  const { product } = await seed(db, editor);
  await db.update(catalogProducts).set({ state: 'published' }).where(eq(catalogProducts.id, product.id));
  await signIn(page, editor);
  await open(page, product.id);
  await expect(price(page)).toHaveText(/Price is set by the Owner or a Manager\./);
  await expect(page.getByText('₹')).toHaveCount(0);
  await box(page, 'How many of one size').fill('7');
  await looks(page, 'sizes-editor', info.project.name, sizes(page));
  await page.getByRole('button', { name: 'Save 1 size' }).click();
  await expect(sizes(page)).toContainText('Saved 1 size.');
  expect((await stored(db, product.id))[0]).toMatchObject({ quantity: 7, priceFinalPaise: 80000 });
  await page.reload();
  await expect(box(page, 'How many of one size')).toHaveValue('7');
});

test('a Manager sends a price, and the waiting line appears', async ({ page, db }, info) => {
  const manager = await addOwnPerson(db, 'manager');
  const { product } = await seed(db, manager);
  await signIn(page, manager);
  await open(page, product.id);
  await box(page, 'Price of one size').fill('950');
  await page.getByRole('button', { name: 'Save stock and send 1 price' }).click();
  await expect(sizes(page)).toContainText('Saved 1 size.');
  await expect(price(page)).toContainText('₹950 waiting for the Owner');
  await expect(box(page, 'Price of one size')).toHaveValue('800');
  expect((await stored(db, product.id))[0]!.priceFinalPaise).toBe(80000);
  await looks(page, 'sizes-manager', info.project.name, sizes(page));
  await looks(page, 'price-manager', info.project.name, price(page));
});

test('a row someone else changed is named, and the others are saved', async ({ page, db }, info) => {
  const owner = await addOwnPerson(db, 'owner');
  const { product, size } = await seedSizes(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  await box(page, 'How many of size 12').fill('9');
  await page.getByRole('checkbox', { name: 'Make size 14' }).check();
  await box(page, 'How many of size 14').fill('3');
  await box(page, 'Price of size 14').fill('1,200');
  await looks(page, 'sizes-owner', info.project.name, sizes(page));
  // Sold from meanwhile.
  await db.update(catalogProductSizes).set({ quantity: 1, version: size.version + 1 }).where(eq(catalogProductSizes.id, size.id));
  await page.getByRole('button', { name: 'Save 2 sizes' }).click();
  await expect(sizes(page)).toContainText(/Saved 1\. Size 12: /);
  await expect(box(page, 'How many of size 12')).toHaveValue('9');
  const after = await stored(db, product.id);
  expect(after).toHaveLength(2);
  expect(after.find((one) => one.id === size.id)!.quantity).toBe(1);
  expect(after.find((one) => one.id !== size.id)).toMatchObject({ quantity: 3, priceFinalPaise: expect.any(Number) });
  await looks(page, 'sizes-refused', info.project.name, sizes(page));
  await looks(page, 'price-owner', info.project.name, price(page));
});

test('unsaved rows ask before leaving, and can be saved from there', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const { product } = await seed(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  await box(page, 'How many of one size').fill('5');
  await page.getByRole('link', { name: 'Back to products' }).click();
  const sheet = page.getByRole('dialog', { name: '1 row not saved' });
  await sheet.getByRole('button', { name: 'Stay' }).click();
  await expect(box(page, 'How many of one size')).toHaveValue('5');
  await page.getByRole('link', { name: 'Back to products' }).click();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(page).toHaveURL(/\/admin\/products(\?.*)?$/);
  expect((await stored(db, product.id))[0]!.quantity).toBe(5);
});

test('a sign-in that ends keeps the typed rows and prices on the page', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const { product } = await seed(db, owner);
  const pieced = await seed(db, owner, { tracking: 'piece' }, false);
  await signIn(page, owner);
  await open(page, product.id);
  await box(page, 'How many of one size').fill('5');
  await db.delete(sessions).where(eq(sessions.userId, owner.id));
  await page.getByRole('button', { name: 'Save 1 size' }).click();
  await expect(sizes(page)).toContainText('You are signed out, so nothing was saved.');
  await expect(box(page, 'How many of one size')).toHaveValue('5');
  await expect(page).toHaveURL(new RegExp(product.id));
  expect((await stored(db, product.id))[0]!.quantity).toBe(2);

  // A piece's price goes by an action that would redirect: it is asked first.
  await signIn(page, owner);
  await open(page, pieced.product.id);
  const code = pieced.pieces[0]!.code;
  await box(page, `Price of ${code}`).fill('500');
  await db.delete(sessions).where(eq(sessions.userId, owner.id));
  await price(page).getByRole('button', { name: 'Save price' }).click();
  await expect(price(page)).toContainText('You are signed out, so nothing was saved.');
  await expect(box(page, `Price of ${code}`)).toHaveValue('500');
  await expect(page).toHaveURL(new RegExp(pieced.product.id));
});

// The sign-in handling in a server action itself: nothing is asked before it by another route.
test('a sign-in that ends is answered on the page by "Are the pieces different?" and the size table', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const { product, size } = await seed(db, owner, {}, false);
  // No stock and no price: how it is counted can still be changed.
  await db.update(catalogProductSizes).set({ quantity: 0 }).where(eq(catalogProductSizes.id, size.id));
  await signIn(page, owner);
  await open(page, product.id);
  await box(page, 'How many of one size').fill('5');
  await db.delete(sessions).where(eq(sessions.userId, owner.id));
  await sizes(page).getByRole('button', { name: 'Each one is different: its own weight and code' }).click();
  const ask = page.getByRole('dialog', { name: 'Change how this is counted?' });
  await ask.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(ask).toContainText('You are signed out, so nothing was saved.');
  await ask.getByRole('button', { name: 'Keep it as it is' }).click();
  await page.getByRole('button', { name: 'Save 1 size' }).click();
  // Said by the question and by the table.
  await expect(sizes(page).getByText('You are signed out, so nothing was saved.')).toHaveCount(2);
  // Time for a redrawn page to have sent the person away.
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveURL(new RegExp(product.id));
  await expect(box(page, 'How many of one size')).toHaveValue('5');
  expect((await stored(db, product.id))[0]!.quantity).toBe(0);
  expect((await db.select().from(catalogProducts).where(eq(catalogProducts.id, product.id)))[0]!.tracking).toBe('count');
});

test('one-off pieces are added, priced and marked from the page', async ({ page, db }, info) => {
  const owner = await addOwnPerson(db, 'owner');
  const { product, pieces } = await seed(db, owner, { tracking: 'piece' }, false);
  await signIn(page, owner);
  await page.goto(`/admin/products/${product.id}?piece=${pieces[0]!.id}`, { waitUntil: 'networkidle' });
  await expect(sizes(page)).toContainText(`You opened piece ${pieces[0]!.code}.`);
  await box(page, 'Weights in grams').fill('4.2, 4.5');
  await expect(sizes(page)).toContainText('2 pieces: 4.2 g, 4.5 g');
  await page.getByRole('button', { name: 'Add 2 pieces' }).click();
  await expect(sizes(page)).toContainText('Added 2 pieces');
  await box(page, 'Same price for all new pieces').fill('600');
  await price(page).getByRole('button', { name: 'Fill' }).click();
  await price(page).getByRole('button', { name: 'Save price' }).click();
  await expect(price(page)).toContainText('Saved 3 prices.');
  await page.getByRole('button', { name: `Mark ${pieces[0]!.code} sold` }).click();
  await expect(sizes(page).getByRole('button', { name: `Put ${pieces[0]!.code} back` })).toBeVisible();
  await looks(page, 'pieces-owner', info.project.name, sizes(page));
  await looks(page, 'piece-prices-owner', info.project.name, price(page));
});

test('a new weight on a product priced from the weight keeps the price that is shown', async ({ page, db }, info) => {
  const owner = await addOwnPerson(db, 'owner');
  const { product } = await seed(db, owner, { method: 'calculator' });
  await signIn(page, owner);
  await open(page, product.id);
  await box(page, 'Weight of one size in grams').fill('12');
  await expect(sizes(page)).toContainText('The weight changed. Check the price.');
  await expect(box(page, 'Price of one size')).toHaveValue('800');
  await box(page, 'Price of one size').fill('');
  await page.getByRole('button', { name: 'Save 1 size' }).click();
  await expect(sizes(page)).toContainText('Type a price. A price cannot be removed here.');
  expect((await stored(db, product.id))[0]).toMatchObject({ weightCentigrams: 1000, priceBeforeGstPaise: 80000 });
  await box(page, 'Price of one size').fill('800');
  await looks(page, 'sizes-reweighed', info.project.name, sizes(page));
  await page.getByRole('button', { name: 'Save 1 size' }).click();
  await expect(sizes(page)).toContainText('Saved 1 size.');
  expect((await stored(db, product.id))[0]).toMatchObject({ weightCentigrams: 1200, priceBeforeGstPaise: 80000 });
  await page.reload();
  await expect(box(page, 'Price of one size')).toHaveValue('800');
});

test('a new size an Editor ticked before the product went live is listed as not saved, and can be discarded', async ({ page, db }) => {
  const editor = await addOwnPerson(db, 'catalog_editor');
  const { product } = await seedSizes(db, editor);
  await signIn(page, editor);
  await open(page, product.id);
  await page.getByRole('checkbox', { name: 'Make size 14' }).check();
  await box(page, 'How many of size 14').fill('3');
  // Published meanwhile, by someone else.
  await db.update(catalogProducts).set({ state: 'published', version: product.version + 1 }).where(eq(catalogProducts.id, product.id));
  await page.getByRole('button', { name: 'Save 1 size' }).click();
  const left = page.getByRole('group', { name: 'Not saved' });
  await expect(left).toContainText('14: how many 3');
  await accessible(page);
  await left.getByRole('button', { name: /^Discard .*14$/ }).click();
  await expect(left).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Make size 14' })).not.toBeChecked();
  expect(await stored(db, product.id)).toHaveLength(1);
});

test('a sign-out that is slow and then fails loses nothing typed', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const { product } = await seed(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  await box(page, 'How many of one size').fill('5');
  let letGo!: () => void;
  const held = new Promise<void>((done) => (letGo = done));
  // Only the sign-out itself, which is a POST to this page, is held back.
  await page.route(new RegExp(product.id), async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await held;
    await route.abort();
  });
  await signOut(page);
  await page.getByRole('dialog', { name: '1 change is not saved' }).getByRole('button', { name: 'Sign out anyway' }).click();
  await expect(page.getByRole('button', { name: 'Signing out…' })).toBeVisible();
  await expect(box(page, 'How many of one size')).toHaveValue('5');
  letGo();
  await expect(page.getByText('Could not sign out. Try again.')).toBeVisible();
  await page.unroute(new RegExp(product.id));
  // "You" is a sheet on a phone, over the page.
  await page.keyboard.press('Escape');
  await expect(box(page, 'How many of one size')).toHaveValue('5');
  await page.getByRole('button', { name: 'Save 1 size' }).click();
  await expect(sizes(page)).toContainText('Saved 1 size.');
  expect((await stored(db, product.id))[0]!.quantity).toBe(5);
});
