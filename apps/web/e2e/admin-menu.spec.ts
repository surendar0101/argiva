/** The admin menu: one row along the bottom of a phone with the rest under More, and the whole list beside the page on a computer. */
import { expect, expectEndClearOfBar, heading, menuLink, signIn, test } from './admin-fixtures';
import { addOwnPerson } from './test-people';

const PHONE = { width: 360, height: 740 };
const DESKTOP = { width: 1280, height: 800 };

test('on a phone the menu is one row with More, and works with the keyboard', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await page.setViewportSize(PHONE);
  await signIn(page, owner);
  const menu = page.getByRole('navigation', { name: 'Admin menu' });

  // One row: Today, Products, Add, Prices and More, each at least 44 px tall, and a bar well under a quarter of the screen.
  const bar = await menu.boundingBox();
  expect(bar!.height).toBeLessThanOrEqual(80);
  await expect(menu.getByRole('link')).toHaveText(['Today', 'Products', 'Add', 'Prices']);
  for (const control of [...(await menu.getByRole('link').all()), menu.getByRole('button', { name: /^More/ })]) {
    const box = await control.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  const more = menu.getByRole('button', { name: /^More/ });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(menu.getByRole('link')).toHaveText(['Today', 'Products', 'Add', 'Prices', 'Categories', 'Size lists and tags', 'Settings', 'People', 'History', 'Practice', 'Help']);
  for (const link of await menu.getByRole('link').all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // Escape closes it and puts focus back on More.
  await page.keyboard.press('Escape');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toBeFocused();
  await expect(menu.getByRole('link')).toHaveText(['Today', 'Products', 'Add', 'Prices']);

  // Choosing an entry goes there and leaves the menu closed, with More marked as the current place.
  await (await menuLink(page, 'Practice')).click();
  await expect(heading(page, 'Practice')).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toHaveAccessibleName('More (current page: Practice)');
  await more.click();
  await expect(menu.getByRole('link', { name: 'Practice' })).toHaveAttribute('aria-current', 'page');
});

test('on a phone the menu does not cover the end of a page', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await page.setViewportSize(PHONE);
  await signIn(page, owner);
  await page.goto('/admin/help');
  await expect(heading(page, 'Help')).toBeVisible();
  await expectEndClearOfBar(page);
});

test('every entry can still be reached before any script has run', async ({ page, db, browser }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  const context = await browser.newContext({ storageState: await page.context().storageState(), javaScriptEnabled: false, viewport: PHONE });
  try {
    const bare = await context.newPage();
    await bare.goto(new URL('/admin', page.url()).toString());
    // The page itself stays on its loading screen without a script; the menu is what has to work.
    await expect(bare.getByRole('main').getByText('Loading', { exact: true })).toHaveCount(1);
    const menu = bare.getByRole('navigation', { name: 'Admin menu' });
    await menu.locator('summary').filter({ hasText: 'More' }).click();
    await expect(menu.getByRole('link', { name: 'People', exact: true })).toBeVisible();
    await menu.getByRole('link', { name: 'People', exact: true }).click();
    await expect(bare).toHaveURL(/\/admin\/staff$/);
    await expect(bare.getByRole('navigation', { name: 'Admin menu' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('on a computer every entry is listed beside the page, with no More', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await page.setViewportSize(DESKTOP);
  await signIn(page, owner);
  const menu = page.getByRole('navigation', { name: 'Admin menu' });
  await expect(menu.getByRole('button', { name: /^More/ })).toBeHidden();
  await expect(menu.getByRole('link')).toHaveText(['Today', 'Products', 'Prices', 'Categories', 'Size lists and tags', 'Settings', 'People', 'History', 'Practice', 'Help']);
  for (const link of await menu.getByRole('link').all()) await expect(link).toBeVisible();
});
