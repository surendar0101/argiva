/**
 * The price sheets and bars on a 390 px phone: nothing behind the bottom bar, targets at least 44 px,
 * a publishing sheet that stays through two Escapes, and Back asking before typing is lost.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, signIn, test } from './admin-fixtures';
import { removeSeeded } from './admin-modes-cleanup';
import { newTag, seedPublished, seedSilver, showOnly } from './admin-prices-helpers';
import { addOwnPerson } from './test-people';

// Playwright reads a fixture's needs from this pattern, so it has to be there even when empty.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'measured at 390 px'));
test.afterEach(removeSeeded);

/** The control is big enough and is what a tap at its middle reaches: nothing lies over it. */
async function expectTappable(control: Locator) {
  await expect(control).toBeVisible();
  const found = await control.evaluate((element) => {
    const tapped = element.matches('input[type="checkbox"]') ? element.closest('label')! : element;
    const { x, y, width, height } = tapped.getBoundingClientRect();
    const at = document.elementFromPoint(x + width / 2, y + height / 2);
    return { width, height, reached: Boolean(at && tapped.contains(at)), by: at?.outerHTML.slice(0, 120) };
  });
  expect(found.width, 'width').toBeGreaterThanOrEqual(43.5);
  expect(found.height, 'height').toBeGreaterThanOrEqual(43.5);
  expect(found.reached, `covered by ${found.by}`).toBe(true);
}

const toTop = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
const toEnd = (page: Page) => page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
/** Both ends of a long page. */
async function expectTappableScrolled(page: Page, control: Locator) {
  await toTop(page);
  await expectTappable(control);
  await toEnd(page);
  await expectTappable(control);
}

/** Every button and field of the open sheet can be brought into view and tapped. */
async function expectSheetTappable(sheet: Locator) {
  for (const control of await sheet.locator('button, input, select').all()) {
    await control.scrollIntoViewIfNeeded();
    await expectTappable(control);
  }
}

/** Holds what the page sends to the server until released. */
async function holdSends(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  await page.route('**/admin**', async (route) => {
    if (route.request().method() === 'POST') {
      held += 1;
      await released;
    }
    await route.continue();
  });
  return { release, held: () => held };
}

test('the bulk bar and the offer sheet are clear of the bottom bar, and the sheet stays while it publishes', async ({ page, db }) => {
  test.slow();
  const tag = newTag();
  await seedPublished(db, tag, 12);
  await signIn(page, await addOwnPerson(db, 'owner'));
  await page.goto(`/admin/products?q=${tag}`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Tick all shown' }).click();
  const bar = page.getByRole('group', { name: 'Ticked products' });
  await expect(bar).toContainText('12 ticked');
  for (const name of ['Change prices', 'Put on offer', 'More for ticked products']) {
    await expectTappableScrolled(page, bar.getByRole('button', { name, exact: true }));
  }
  // The last row, at the end of the page, is above the bar over the ticked products.
  await toEnd(page);
  await expectTappable(page.getByRole('checkbox', { name: /^Tick Priced kada/ }).last());

  await bar.getByRole('button', { name: 'More for ticked products' }).click();
  const more = page.getByRole('dialog', { name: 'Ticked products' });
  await expectSheetTappable(more);
  await page.keyboard.press('Escape');

  await bar.getByRole('button', { name: 'Put on offer' }).click();
  const sheet = page.getByRole('dialog', { name: 'Offer on 12 products' });
  const start = sheet.getByRole('button', { name: 'Start offer on 12 products' });
  await expect(start).toBeEnabled();
  await expectSheetTappable(sheet);

  const sends = await holdSends(page);
  await start.click();
  await expect.poll(sends.held).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeVisible();
  sends.release();
  await expect(page.getByRole('status').filter({ hasText: 'Offer saved on 12 products.' })).toBeVisible();
  await expect(sheet).toHaveCount(0);
});

test('the rate change steps are clear of the bottom bar, and the publishing sheet survives two Escapes', async ({ page, db }) => {
  test.slow();
  const tag = newTag();
  const silver = await seedSilver(db, tag);
  await seedPublished(db, tag, 8, silver.id);
  await signIn(page, await addOwnPerson(db, 'owner'));
  await page.goto('/admin/prices', { waitUntil: 'networkidle' });
  const rate = page.getByLabel(`New rate for ${silver.name}, ₹ per gram`);
  if (!(await rate.isVisible())) await page.getByRole('button', { name: '1 Rate' }).click();
  await rate.fill('120');
  await expectTappableScrolled(page, page.getByRole('button', { name: 'Next: check prices' }));
  await page.getByRole('button', { name: 'Next: check prices' }).click();
  await expect(page.getByRole('button', { name: 'Next: publish' })).toBeVisible();
  await showOnly(page, tag);
  const rows = page.getByRole('listitem').filter({ hasText: tag });
  await expect(rows).toHaveCount(8);
  for (const tick of await rows.getByRole('checkbox').all()) await tick.check();
  await expectTappableScrolled(page, page.getByRole('button', { name: 'Next: publish' }));
  await expectTappable(rows.last().getByRole('button', { name: /^why\? / }));

  await rows.last().getByRole('button', { name: /^why\? / }).click();
  const why = page.getByRole('dialog');
  await expect(why.getByRole('heading', { name: 'How customers will see it' })).toBeVisible();
  await expectSheetTappable(why);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Next: publish' }).click();
  const sheet = page.getByRole('dialog', { name: 'Publish 8 prices?' });
  await expectSheetTappable(sheet);
  const sends = await holdSends(page);
  await sheet.getByRole('button', { name: 'Publish 8 prices' }).click();
  await expect.poll(sends.held).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeVisible();
  sends.release();
  await expect(page.getByRole('status').filter({ hasText: 'Published 8 prices' })).toBeVisible();
  await expect(sheet).toHaveCount(0);
});

test('Change many is clear of the bottom bar, and Back asks before its typing is lost', async ({ page, db }) => {
  test.slow();
  const tag = newTag();
  await seedPublished(db, tag, 8);
  await signIn(page, await addOwnPerson(db, 'manager'));
  await page.goto('/admin/prices?tab=many', { waitUntil: 'networkidle' });
  await showOnly(page, tag);
  await page.getByRole('button', { name: 'Tick all shown', exact: true }).click();
  await page.getByLabel('Amount').fill('10');
  await page.getByRole('button', { name: '%' }).click();
  const send = page.getByRole('button', { name: 'Send 8 for approval' });
  await expectTappableScrolled(page, send);
  await send.click();
  const sheet = page.getByRole('dialog', { name: 'Send 8 prices for approval?' });
  await expectSheetTappable(sheet);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  await page.goBack();
  const leave = page.getByRole('dialog', { name: '8 prices not sent.' });
  await expectSheetTappable(leave);
  await leave.getByRole('button', { name: 'Stay' }).click();
  await expect(page).toHaveURL('/admin/prices?tab=many');
  await page.goBack();
  await leave.getByRole('button', { name: 'Leave without sending' }).click();
  await expect(page).toHaveURL('/admin');
});
