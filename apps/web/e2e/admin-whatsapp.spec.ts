/** The Owner turns Ask on WhatsApp on, a shopper sees the link on a product, and turned off it is gone. */
import { shopSettings } from '@argiva/db';
import { accessible, expect, openForm, signIn, test } from './admin-fixtures';
import { addOwnPerson } from './test-people';

const PHONE = { width: 390, height: 844 };
/** Set to a folder to keep the screenshots of the task. */
const SHOTS = process.env.TASK5_SHOTS;

// One shared setting: the two device projects must not turn it on and off under each other.
test.describe.configure({ mode: 'serial' });

test('the Owner switches Ask on WhatsApp on and off, and the shop follows', async ({ page, db, openBrowser }, info) => {
  test.skip(info.project.name !== 'desktop', 'one shared setting: run once');
  test.slow();
  await db.delete(shopSettings);
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  await openForm(page, '/admin/settings', 'Save WhatsApp setting');
  await expect(page.getByLabel('Show it in the shop')).toHaveValue('no');
  await accessible(page);

  // Yes without a number is refused beside the number.
  await page.getByLabel('Show it in the shop').selectOption('yes');
  await page.getByRole('button', { name: 'Save WhatsApp setting' }).click();
  await expect(page.getByLabel('WhatsApp number')).toBeFocused();
  await expect(page.getByLabel('WhatsApp number')).toHaveAccessibleDescription(/Enter the WhatsApp number first\./);

  await page.getByLabel('WhatsApp number').fill('98765 43210');
  await page.getByRole('button', { name: 'Save WhatsApp setting' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved. Shoppers see the change on their next visit.' })).toBeVisible();
  if (SHOTS) {
    await page.setViewportSize(PHONE);
    await page.getByRole('heading', { name: 'Ask on WhatsApp' }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/settings-form-390.png`, fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
  }

  // A shopper, with no JavaScript needed for the link.
  const shopper = await openBrowser();
  await shopper.setViewportSize(PHONE);
  await shopper.goto('/products/test-fixed-chain', { waitUntil: 'networkidle' });
  const link = shopper.getByRole('link', { name: 'Ask on WhatsApp' }).first();
  await expect(link).toBeVisible();
  const message = 'Hi ARGIVA, I have a question about Test Fixed Chain (TEST-FIXED-CHAIN).';
  await expect(link).toHaveAttribute('href', `https://wa.me/919876543210?text=${encodeURIComponent(message)}`);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await accessible(shopper);
  if (SHOTS) await shopper.screenshot({ path: `${SHOTS}/product-link-on-390.png`, fullPage: true });
  await shopper.goto('/contact', { waitUntil: 'networkidle' });
  await expect(shopper.getByRole('link', { name: 'Ask on WhatsApp' }).first()).toBeVisible();

  // Off: gone on the next visit.
  await page.getByLabel('Show it in the shop').selectOption('no');
  await page.getByRole('button', { name: 'Save WhatsApp setting' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved. Shoppers see the change on their next visit.' })).toBeVisible();
  await shopper.goto('/products/test-fixed-chain', { waitUntil: 'networkidle' });
  await expect(shopper.getByRole('link', { name: /WhatsApp/ })).toHaveCount(0);
  await expect(shopper.locator('body')).not.toContainText('WhatsApp');
  await expect(shopper.getByRole('heading', { level: 1, name: 'Test Fixed Chain' })).toBeVisible();
  if (SHOTS) {
    await shopper.locator('footer').scrollIntoViewIfNeeded();
    await shopper.locator('footer').screenshot({ path: `${SHOTS}/footer-off-390.png` });
  }
  await shopper.goto('/contact', { waitUntil: 'networkidle' });
  await expect(shopper.locator('body')).not.toContainText('WhatsApp');
});
