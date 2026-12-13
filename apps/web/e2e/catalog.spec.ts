import { expect, test, type Page } from '@playwright/test';

const product = (page: Page, name: string) => page.getByRole('link', { name, exact: true });

async function openChains(page: Page) {
  await page.goto('/collections/chains-and-pendants', { waitUntil: 'networkidle' });
  await expect(product(page, 'Test Fixed Chain')).toBeVisible();
  await expect(product(page, 'Test Second Chain')).toBeVisible();
}

async function applyInSheet(page: Page, fill: (sheet: ReturnType<Page['getByRole']>) => Promise<void>) {
  await page.getByRole('button', { name: 'Filter and sort' }).click();
  const sheet = page.getByRole('dialog', { name: 'Filter and sort' });
  await fill(sheet);
  await sheet.getByRole('button', { name: 'Show results' }).click();
  await expect(sheet).toBeHidden();
}

test('the finish filter narrows the collection, lives in the address and can be removed', async ({ page }) => {
  await openChains(page);

  await applyInSheet(page, (sheet) => sheet.getByRole('radio', { name: 'Plain', exact: true }).check());
  await expect(page).toHaveURL(/finish=plain/);
  await expect(product(page, 'Test Fixed Chain')).toBeVisible();
  await expect(product(page, 'Test Second Chain')).toBeHidden();

  await page.getByRole('link', { name: 'Remove filter: Plain' }).click();
  await expect(product(page, 'Test Second Chain')).toBeVisible();
  await expect(page).not.toHaveURL(/finish=/);
});

test('the maximum price narrows the collection', async ({ page }) => {
  await openChains(page);
  await applyInSheet(page, (sheet) => sheet.getByRole('spinbutton', { name: /Highest price/ }).fill('2000'));
  await expect(page).toHaveURL(/max=2000/);
  await expect(product(page, 'Test Fixed Chain')).toBeVisible();
  await expect(product(page, 'Test Second Chain')).toBeHidden();
});

test('a filtered address shows the same list in a new window', async ({ page, context }) => {
  await page.goto('/collections/chains-and-pendants?max=2000', { waitUntil: 'networkidle' });
  const other = await context.newPage();
  await other.goto(page.url(), { waitUntil: 'networkidle' });
  await expect(product(other, 'Test Fixed Chain')).toBeVisible();
  await expect(product(other, 'Test Second Chain')).toBeHidden();
  await expect(other.getByRole('link', { name: /Remove filter: Up to/ })).toBeVisible();
});

test('nothing found can be cleared', async ({ page }) => {
  await page.goto('/collections/chains-and-pendants?max=1', { waitUntil: 'networkidle' });
  await expect(page.getByText('Nothing matches yet.')).toBeVisible();
  await page.getByRole('link', { name: 'Clear filters' }).click();
  await expect(product(page, 'Test Second Chain')).toBeVisible();
});

test('back from a product returns to the same filtered list, in the same place', async ({ page }) => {
  await page.goto('/shop?max=100000&show=24', { waitUntil: 'networkidle' });
  const chain = product(page, 'Test Fixed Chain');
  await chain.scrollIntoViewIfNeeded();
  const before = await chain.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  await chain.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Test Fixed Chain' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/shop\?max=100000/);
  await expect(chain).toBeVisible();
  await expect(page.getByRole('link', { name: /Remove filter: Up to/ })).toBeVisible();
  const after = await chain.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  expect(Math.abs(after - before)).toBeLessThan(2);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(0);
  const top = await chain.evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(0);
});

test('the sheet gives focus back to its button', async ({ page }) => {
  await openChains(page);
  const button = page.getByRole('button', { name: 'Filter and sort' });
  await button.click();
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
});

test('an unknown collection answers 404', async ({ request }) => {
  expect((await request.get('/collections/no-such-collection')).status()).toBe(404);
});

test('all silver lists products from every collection, and a gift heading', async ({ page }) => {
  await page.goto('/shop', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'All silver' })).toBeVisible();
  await expect(product(page, 'Test Fixed Chain')).toBeVisible();
  await expect(product(page, 'Test Rate Anklet')).toBeVisible();
  await page.goto('/shop?for=mother', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1, name: 'Gifts for your mother' })).toBeVisible();
});

test('the header bar does not overflow at 900 px', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto('/', { waitUntil: 'networkidle' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const bar = page.locator('header').first();
  const box = await bar.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(box.scroll).toBeLessThanOrEqual(box.client);
});

test('a product without a confirmed price is listed but cannot be bought', async ({ page }) => {
  await page.goto('/collections/anklets', { waitUntil: 'networkidle' });
  await expect(product(page, 'Test Rate Anklet')).toBeVisible();
  // Other specs publish products of their own, so look only at this one's card.
  await expect(page.getByRole('article').filter({ has: product(page, 'Test Rate Anklet') })).toContainText('Price unavailable');

  await product(page, 'Test Rate Anklet').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Test Rate Anklet' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Purchase' }).getByRole('button', { name: 'Price unavailable' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add to bag' })).toHaveCount(0);
});

test('search finds products, including unpriced ones', async ({ page }) => {
  await page.goto('/search', { waitUntil: 'networkidle' });
  await page.getByRole('searchbox', { name: 'Search products' }).fill('Test');
  await page.getByRole('search').getByRole('button', { name: 'Search' }).click();

  for (const name of ['Test Fixed Chain', 'Test Second Chain', 'Test Rate Anklet']) {
    await expect(product(page, name)).toBeVisible();
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the Filter and sort button still opens its sheet', async ({ page, browser }) => {
    // `command="show-modal"` is done by the browser itself; ask a browser with scripts on whether this one can.
    const probe = await browser.newContext();
    const probePage = await probe.newPage();
    const supported = await probePage.evaluate(() => 'commandForElement' in HTMLButtonElement.prototype);
    await probe.close();
    test.skip(!supported, 'this test browser does not support command="show-modal", so no-script opening cannot be checked here');

    await page.goto('/collections/chains-and-pendants');
    await expect(product(page, 'Test Fixed Chain')).toBeVisible();
    await page.getByRole('button', { name: 'Filter and sort' }).click();
    await expect(page.getByRole('dialog', { name: 'Filter and sort' })).toBeVisible();
  });
});

test('a product page offers the other pieces of its collection, and a tile there opens that piece', async ({ page }) => {
  await page.goto('/products/test-fixed-chain', { waitUntil: 'networkidle' });
  const other = page.getByRole('link', { name: 'Test Second Chain', exact: true });
  await other.scrollIntoViewIfNeeded();
  await expect(other).toBeVisible();
  await other.click();
  await expect(page).toHaveURL(/\/products\/test-second-chain$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Test Second Chain' })).toBeVisible();
});
