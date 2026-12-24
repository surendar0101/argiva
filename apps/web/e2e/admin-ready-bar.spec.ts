/**
 * The Ready bar on the product page in a real browser: publish and Undo, archive with a waiting price
 * and Undo, one copy for two taps, a missing item to its field, and a typed price before publishing.
 */
import { catalogProducts, changeRequests } from '@argiva/db';
import type { Page } from '@playwright/test';
import { and, eq, like } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { accessible, expect, signIn, test } from './admin-fixtures';
import { publishSeed, retireSeed, seedProduct, type SeedOptions } from './product-seed';
import { addOwnPerson, type TestDatabase, type TestPerson } from './test-people';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

/** Set to a folder to have the bar, menu, sheet and toast photographed. */
const SHOTS = process.env.SHOTS;

async function seeded(db: TestDatabase, person: TestPerson, over: Partial<SeedOptions> = {}) {
  const tag = randomBytes(5).toString('hex');
  return seedProduct(db, { tag, tracking: 'count', method: 'piece_rate', createdBy: person.id, photos: 1, ...over });
}
const stored = async (db: TestDatabase, id: string) => (await db.select().from(catalogProducts).where(eq(catalogProducts.id, id)))[0]!;

const bar = (page: Page) => page.getByRole('region', { name: 'Publishing' });
const toast = (page: Page) => page.getByTestId('undo-toast');
/** A counted size is priced in the size table. */
const price = (page: Page) => page.getByLabel(/^Price of /).first();
const sendPrice = (page: Page) => page.getByRole('button', { name: 'Save stock and send 1 price' }).click();

async function open(page: Page, id: string) {
  await page.goto(`/admin/products/${id}`, { waitUntil: 'networkidle' });
  await expect(bar(page)).toBeVisible();
}

async function menu(page: Page, choice: string) {
  await bar(page).getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('dialog', { name: 'More actions' }).getByRole('button', { name: choice }).click();
}

/** The bar lies wholly above the bottom menu (there is none on a computer) and within the window. */
async function barClearOfMenu(page: Page) {
  // At the top of the page the bar is stuck, at the end it rests in its own place; both clear the menu.
  for (const end of [false, true]) {
    const gap = await page.evaluate((toEnd) => {
      window.scrollTo(0, toEnd ? document.body.scrollHeight : 0);
      const ready = document.getElementById('section-publish')!.getBoundingClientRect();
      const menu = [...document.querySelectorAll('nav')].find((one) => {
        const box = one.getBoundingClientRect();
        return getComputedStyle(one).position === 'sticky' && box.top > window.innerHeight / 2;
      });
      return (menu ? menu.getBoundingClientRect().top : window.innerHeight) - ready.bottom;
    }, end);
    expect(gap).toBeGreaterThanOrEqual(-0.5);
    expect(gap).toBeLessThanOrEqual(end ? 48 : 8);
  }
}

test('a product is published by keyboard, and Undo takes it back', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const { product } = await seeded(db, owner);
  await signIn(page, owner);
  // The old check address leads to the bar.
  await page.goto(`/admin/products/${product.id}/check`, { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(new RegExp(`/admin/products/${product.id}#section-publish$`));
  await expect(bar(page).getByText('Ready to publish')).toBeVisible();
  await barClearOfMenu(page);
  await accessible(page);

  await bar(page).getByRole('button', { name: 'Publish', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('Published Seed');
  await expect(bar(page).getByText(/^Live since /)).toBeVisible();
  expect(await stored(db, product.id)).toMatchObject({ state: 'published', publishedBy: owner.id });
  await accessible(page);

  await page.keyboard.press('Tab');
  await expect(toast(page).getByRole('button', { name: 'Undo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('is a draft again');
  await expect(bar(page).getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  expect(await stored(db, product.id)).toMatchObject({ state: 'draft', publishedAt: null });
});

test('a live product with a waiting price is archived, then Undo makes it live again', async ({ page, db, openBrowser }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  const { product } = await seeded(db, owner);
  await publishSeed(db, product.id, owner.id);
  const waiting = () =>
    db.select().from(changeRequests).where(and(eq(changeRequests.requestedBy, manager.id), eq(changeRequests.status, 'pending')));
  try {
    const other = await openBrowser();
    await signIn(other, manager);
    await open(other, product.id);
    await price(other).fill('2050');
    await sendPrice(other);
    await expect.poll(async () => (await waiting()).length).toBe(1);

    await signIn(page, owner);
    await open(page, product.id);
    await expect(bar(page).getByText('₹2,050 waiting for the Owner')).toBeVisible();
    await menu(page, 'Archive');
    await expect(toast(page)).toContainText('1 waiting price set aside. It needs sending again.');
    await expect(bar(page).getByRole('button', { name: 'Bring back as a draft' })).toBeVisible();
    expect((await stored(db, product.id)).state).toBe('archived');

    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(toast(page)).toContainText('It is live again.');
    await expect(toast(page)).toContainText('needs sending again');
    await expect(bar(page).getByText(/^Live since /)).toBeVisible();
    expect((await stored(db, product.id)).state).toBe('published');
    expect(await waiting()).toHaveLength(0);
  } finally {
    await retireSeed(db, product.id);
  }
});

test('two taps on Make a copy make one copy', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const { product } = await seeded(db, owner);
  const copies = () => db.select().from(catalogProducts).where(like(catalogProducts.name, `${product.name}%`));
  await signIn(page, owner);
  await open(page, product.id);
  await menu(page, 'Copy product');
  await page.getByRole('button', { name: 'Make a copy' }).dblclick();
  await expect(page).not.toHaveURL(new RegExp(product.id));
  await expect(toast(page)).toContainText('Copied as ');
  await page.waitForLoadState('networkidle');
  const after = await copies();
  expect(after.length).toBe(2);
  await expect(toast(page)).toContainText(`Copied as ${after.find((one) => one.id !== product.id)!.code}`);
});

test('a missing item leads to its field, clear of the bar, without a history step', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const { product } = await seeded(db, owner, { withoutCare: true, photos: 0 });
  await signIn(page, owner);
  await open(page, product.id);
  const steps = await page.evaluate(() => window.history.length);
  await bar(page).getByRole('link', { name: 'care' }).click();
  const care = page.locator('#product-careInstructions');
  await expect(care).toBeFocused();
  const [field, ready] = [(await care.boundingBox())!, (await bar(page).boundingBox())!];
  expect(field.y + field.height).toBeLessThanOrEqual(ready.y);
  expect(await page.evaluate(() => window.history.length)).toBe(steps);
  await accessible(page);

  // Filled and saved, it leaves the list with no reload.
  await care.fill('Keep dry.');
  await care.blur();
  await expect(bar(page).getByRole('link', { name: 'care' })).toHaveCount(0);
  await expect(bar(page).getByRole('link', { name: 'photo' })).toBeVisible();

  // Going through the page by keyboard, the focused control is never under the bar.
  await page.locator('#product-name').focus();
  for (let step = 0; step < 25; step += 1) {
    await page.keyboard.press('Tab');
    const covered = await page.evaluate(() => {
      const on = document.activeElement as HTMLElement;
      const readyBar = document.getElementById('section-publish')!;
      if (on === document.body || readyBar.contains(on) || on.closest('nav')) return null;
      const box = on.getBoundingClientRect();
      return box.bottom > readyBar.getBoundingClientRect().top + 1 ? `${on.tagName} ${on.id} ${on.textContent?.slice(0, 30)}` : null;
    });
    expect(covered).toBeNull();
  }
});

test('Publish with a typed price asks first, and going on keeps it', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const { product, size } = await seeded(db, owner);
  try {
    await signIn(page, owner);
    await open(page, product.id);
    await price(page).fill('1234');
    await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Price not saved' });
    await sheet.getByRole('button', { name: 'Stay' }).click();
    expect((await stored(db, product.id)).state).toBe('draft');

    await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
    await sheet.getByRole('button', { name: 'Publish without saving' }).click();
    await expect(toast(page)).toContainText('Published');
    await expect(price(page)).toHaveValue('1234');
    const { catalogProductSizes } = await import('@argiva/db');
    const [kept] = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.id, size.id));
    expect(kept!.priceFinalPaise).toBe(80000);

    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(bar(page).getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
    // Saving them first publishes with the new price.
    await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
    await sheet.getByRole('button', { name: 'Save prices' }).click();
    await expect(toast(page)).toContainText('Published');
    const [saved] = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.id, size.id));
    expect(saved!.priceFinalPaise).toBe(123400);
  } finally {
    await retireSeed(db, product.id);
  }
});

test('photographs', async ({ page, db, openBrowser }, info) => {
  test.skip(!SHOTS, 'only with SHOTS set');
  test.setTimeout(240_000);
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  const editor = await addOwnPerson(db, 'catalog_editor');
  const missing = (await seeded(db, owner, { withoutCare: true, photos: 0, priced: false })).product;
  const { product } = await seeded(db, owner);
  const { product: live } = await seeded(db, owner);
  await publishSeed(db, live.id, owner.id);
  const width = info.project.name === 'phone' ? 390 : 1280;
  await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
  const shoot = async (name: string, on: Page = page) => {
    for (const scheme of ['light', 'dark'] as const) {
      await on.emulateMedia({ colorScheme: scheme });
      await on.screenshot({ path: `${SHOTS}/${name}-${width}-${scheme}.png` });
    }
  };
  try {
    await signIn(page, manager);
    await open(page, live.id);
    await price(page).fill('2050');
    await sendPrice(page);
    await expect(bar(page).getByText('₹2,050 waiting for the Owner')).toBeVisible();
    await page.context().clearCookies();

    await signIn(page, owner);
    await open(page, missing.id);
    await shoot('bar-missing');
    await open(page, live.id);
    await shoot('bar-live-waiting');
    await open(page, product.id);
    await shoot('bar-ready');
    await bar(page).getByRole('button', { name: 'More actions' }).click();
    await shoot('menu');
    await page.getByRole('dialog').getByRole('button', { name: 'Copy product' }).click();
    await shoot('copy-sheet');
    await page.keyboard.press('Escape');
    await price(page).fill('999');
    await bar(page).getByRole('button', { name: 'Publish', exact: true }).click();
    await shoot('typed-sheet');
    await page.getByRole('button', { name: 'Publish without saving' }).click();
    await expect(toast(page)).toBeVisible();
    await toast(page).hover();
    await shoot('toast-published');
    await menu(page, 'Archive');
    await page.getByRole('button', { name: 'Archive without saving' }).click();
    await expect(toast(page)).toContainText('Archived');
    await toast(page).hover();
    await shoot('toast-archived');

    const theirs = await openBrowser();
    await theirs.setViewportSize(page.viewportSize()!);
    await signIn(theirs, editor);
    await open(theirs, missing.id);
    await shoot('bar-editor', theirs);
  } finally {
    await retireSeed(db, live.id);
    await retireSeed(db, product.id);
  }
});
