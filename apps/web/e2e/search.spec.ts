import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function openPanel(page: Page) {
  await page.getByRole('link', { name: 'Search', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Search' });
  await expect(panel).toBeVisible();
  return { panel, box: panel.getByRole('searchbox', { name: 'Search products' }) };
}

test('from home to a product through search takes two taps and the typing', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  const { panel, box } = await openPanel(page); // tap one
  await expect(box).toBeFocused();
  await page.keyboard.type('anklat'); // spelled wrongly on purpose
  await panel.getByRole('link', { name: /Test Rate Anklet/ }).click(); // tap two
  await expect(page).toHaveURL(/\/products\/test-rate-anklet$/);
  await expect(panel).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Test Rate Anklet' })).toBeVisible();
});

test('arrows and Enter choose, Escape closes and gives the header its focus back', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  const first = await openPanel(page);
  await page.keyboard.press('Escape');
  await expect(first.panel).toBeHidden();
  await expect(page.getByRole('link', { name: 'Search', exact: true })).toBeFocused();

  const { panel } = await openPanel(page);
  await page.keyboard.type('fixed chain');
  const hit = panel.getByRole('link', { name: /Test Fixed Chain/ });
  await expect(hit).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(hit).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/products\/test-fixed-chain$/);

  // The word that led there is now offered again, on this device.
  const again = await openPanel(page);
  await expect(again.panel.getByRole('list', { name: 'Recent searches' }).getByRole('link', { name: 'fixed chain' })).toBeVisible();
});

test('the open panel, with and without results, has no serious accessibility violations', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  const { panel, box } = await openPanel(page);
  const serious = async () => {
    const { violations } = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    return violations.filter((one) => one.impact === 'serious' || one.impact === 'critical').map((one) => one.id);
  };
  expect(await serious()).toEqual([]);
  await box.fill('chain');
  await expect(panel.getByRole('link', { name: /Test Fixed Chain/ })).toBeVisible();
  await expect(panel.getByRole('status')).toContainText('found for “chain”');
  expect(await serious()).toEqual([]);
  await box.fill('zzzz');
  await expect(panel.getByRole('heading', { name: 'Nothing found for “zzzz”.' })).toBeVisible();
  expect(await serious()).toEqual([]);
});

test('a failed request says so and offers the search page', async ({ page }) => {
  await page.route('**/search-suggestions*', (route) => route.abort());
  await page.goto('/', { waitUntil: 'networkidle' });
  const { panel, box } = await openPanel(page);
  await box.fill('chain');
  await panel.getByRole('link', { name: 'Try the search page' }).click();
  await expect(page).toHaveURL(/\/search\?q=chain$/);
  await expect(page.getByRole('link', { name: 'Test Fixed Chain', exact: true })).toBeVisible();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test("the header's search goes to the search page, whose form works", async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Search', exact: true }).click();
    await expect(page).toHaveURL(/\/search$/);
    await page.getByRole('searchbox', { name: 'Search products' }).fill('anklat');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Test Rate Anklet', exact: true })).toBeVisible();
  });
});
