/**
 * Practice photos and publishing in a real browser, on a phone and a computer: photos are shown from
 * the device, nothing is uploaded and nothing is kept. Each screen is checked with axe.
 */
import type { Page, Request } from '@playwright/test';
import sharp from 'sharp';
import { expect, heading, signIn, test, violationsOn } from './admin-fixtures';
import { addOwnPerson } from './test-people';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function accessible(page: Page) {
  await page.waitForLoadState('networkidle');
  const violations = await violationsOn(page);
  expect(violations.map((violation) => ({ rule: violation.id, elements: violation.nodes.map((node) => node.target.join(' ')) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test('practice photos stay on the device, and publishing follows the role', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const requests: Request[] = [];
  page.context().on('request', (request) => requests.push(request));
  await signIn(page, owner);
  const opened = await page.goto('/admin/playground?tab=products', { waitUntil: 'networkidle' });
  // Scripts on the admin may connect to this site (and the photo storage, when it is R2) only.
  const policies = (await opened!.headersArray()).filter((h) => h.name.toLowerCase() === 'content-security-policy');
  expect(policies).toHaveLength(1);
  // On a developer's computer (APP_ENV=local) the dev server's sockets are also allowed.
  expect(policies[0]!.value).toMatch(/connect-src 'self'( ws: wss:)?$/);
  // The image optimiser cannot be pointed at the staff-only photo route.
  const optimised = await page.request.get('/_next/image?url=%2Fadmin%2Fphoto-files%2Fphotos%2Fa%2Fb%2F400.webp&w=64&q=75');
  expect(optimised.status()).toBe(400);
  const shop = await page.request.get('/');
  expect(shop.headers()['content-security-policy']).toMatch(/connect-src 'self'$/);
  await expect(heading(page, 'Practice')).toBeVisible();
  await page.waitForLoadState('networkidle');
  const loaded = requests.length;

  await page.getByRole('link', { name: 'Practice kada' }).click();
  await expect(page.getByText(/never uploaded/).first()).toBeVisible();
  await accessible(page);

  const jpeg = await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 90, g: 120, b: 160 } } }).jpeg().toBuffer();
  await page.getByRole('region', { name: 'Photos', exact: true }).getByLabel('Choose', { exact: true }).setInputFiles([
    { name: 'one.jpg', mimeType: 'image/jpeg', buffer: jpeg },
    { name: 'two.jpg', mimeType: 'image/jpeg', buffer: jpeg },
  ]);
  await expect(page.getByText('2 of 5', { exact: true })).toBeVisible();
  const images = page.getByRole('region', { name: 'Photos', exact: true }).getByRole('img');
  await expect(images).toHaveCount(2);
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBe(900);
    expect(await image.getAttribute('src')).toMatch(/^blob:/);
  }
  await accessible(page);

  await page.getByRole('button', { name: 'Options for photo 1' }).click();
  await page.getByRole('button', { name: 'Move photo 1 later' }).click();
  await expect(page.getByText(/^Practice: That photo is now photo 2/)).toBeVisible();

  // The preview shows the pictures this tab holds.
  const opening = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
  const preview = await opening;
  const shown = preview.frameLocator('iframe').locator('img[src^="blob:"]').first();
  await expect.poll(() => shown.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBe(900);
  await preview.close();

  // Publishing: care instructions, then the Owner publishes.
  await page.getByLabel('Care', { exact: true }).fill('Wipe dry.');
  await page.getByLabel('Care', { exact: true }).blur();
  await expect(page.getByTestId('save-status')).toContainText('Practice: All changes saved');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText(/^Practice: Published/).first()).toBeVisible();
  await accessible(page);

  // Nothing was sent: no change request, and no picture, from the first practice screen on.
  // Loading a picture from its blob: address is the browser reading its own memory, not a request out.
  const sent = requests
    .slice(loaded)
    .filter((request) => !request.url().startsWith('blob:') && !new URL(request.url()).pathname.startsWith('/_next/static/'));
  // Only the practice preview's own two pages were opened.
  expect(sent.map((request) => `${request.method()} ${new URL(request.url()).pathname.replace(/[0-9a-f-]{36}/, ':id')}`)).toEqual([
    'GET /admin/playground/preview/products/:id',
    'GET /admin/playground/preview/products/:id/frame',
  ]);

  // Leaving the page keeps the practice but not the pictures.
  await page.reload({ waitUntil: 'networkidle' });
  // The reload keeps the product open.
  await expect(page.getByRole('heading', { level: 1, name: 'Practice kada' })).toBeVisible();
  await expect(page.getByText(/Photo not kept/).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Photos', exact: true }).getByRole('img')).toHaveCount(0);
  await accessible(page);
});
