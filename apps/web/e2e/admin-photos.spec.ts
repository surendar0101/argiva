/**
 * Real uploads from the browser to the local photo folder, on a phone and a computer: add, describe,
 * reorder, replace, remove, then publish and unpublish. Each screen is checked with axe.
 */
import { catalogPhotos, catalogPhotoUploads, catalogProducts, catalogProductSizes } from '@argiva/db';
import type { Page } from '@playwright/test';
import { asc, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { expect, signIn, test, violationsOn } from './admin-fixtures';
import { addOwnPerson } from './test-people';
import { seedProduct, shopCategory } from './product-seed';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

const picture = async (name: string, r: number) => ({
  name,
  mimeType: 'image/jpeg',
  buffer: await sharp({ create: { width: 900, height: 600, channels: 3, background: { r, g: 120, b: 160 } } })
    .jpeg()
    .toBuffer(),
});

async function accessible(page: Page) {
  await page.waitForLoadState('networkidle');
  const violations = await violationsOn(page);
  expect(violations.map((violation) => ({ rule: violation.id, elements: violation.nodes.map((node) => node.target.join(' ')) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

const photoSection = (page: Page) => page.getByRole('region', { name: 'Photos', exact: true });
const choose = (page: Page) => page.getByLabel('Choose', { exact: true });

/** Every photo on screen has really loaded from the staff-only route. */
async function loaded(page: Page, count: number) {
  const images = photoSection(page).getByRole('img');
  await expect(images).toHaveCount(count);
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBe(400);
  }
}

test('the Owner uploads photos, arranges them and publishes', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const tag = `${owner.id.slice(0, 8)}-${Date.now() % 100000}`;
  const category = await shopCategory(db);
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name: `Photo ring ${tag}`,
      code: `PH-${tag}`.toUpperCase(),
      categoryId: category.id,
      tracking: 'count',
      method: 'piece_rate',
      purity: '92.5',
      finish: 'plain',
      description: 'A ring for the photo test.',
      careInstructions: 'Keep dry.',
    })
    .returning();
  await db.insert(catalogProductSizes).values({
    productId: product!.id,
    priceBeforeGstPaise: 80000,
    priceFinalPaise: 80000,
    priceHandSet: true,
    priceInput: {
      method: 'piece_rate',
      typedPricePaise: 80000,
      rounding: { stepPaise: 100, mode: 'nearest' },
      gst: { enabled: false, rateBasisPoints: 300 },
    },
  });
  const path = `/admin/products/${product!.id}`;
  const photos = () =>
    db.select().from(catalogPhotos).where(eq(catalogPhotos.productId, product!.id)).orderBy(asc(catalogPhotos.position));

  await signIn(page, owner);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await accessible(page);
  const section = photoSection(page);
  await expect(section.getByText('0 of 5')).toBeVisible();

  // A file that does not reach storage holds no place afterwards, and stays to be tried again.
  const pending = () => db.select().from(catalogPhotoUploads).where(eq(catalogPhotoUploads.productId, product!.id));
  await page.route('**/admin/photo-files/pending/**', (route) => route.abort());
  await choose(page).setInputFiles(await picture('lost.jpg', 10));
  await expect(section.getByRole('alert')).toContainText('The photo did not upload completely.');
  expect(await pending()).toEqual([]);
  await page.unroute('**/admin/photo-files/pending/**');
  await section.getByRole('button', { name: 'Discard lost.jpg' }).click();

  // Two real photos and a file that is not one: the bad file says why and the others are saved.
  await choose(page).setInputFiles([
    await picture('first.jpg', 200),
    { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture at all') },
    await picture('second.jpg', 40),
  ]);
  await expect(section.getByText('2 of 5')).toBeVisible({ timeout: 30_000 });
  await expect(section.getByRole('alert')).toContainText('notes.jpg: ');
  await expect(section.getByRole('button', { name: /notes\.jpg/ })).toHaveCount(0);
  // Read, and put away.
  await section.getByRole('button', { name: 'Close this message' }).click();
  await expect(section.getByRole('alert')).toHaveCount(0);
  await accessible(page);
  await loaded(page, 2);
  const [first, second] = await photos();

  await section.getByRole('button', { name: 'Options for photo 2' }).click();
  await page.getByLabel('Description of photo 2').fill('Side view');
  await page.getByRole('button', { name: 'Save description' }).click();
  await expect(section.getByText('Description saved.')).toBeVisible();
  // By keyboard: the second photo becomes the main one, and the focus stays on the button.
  await page.getByRole('button', { name: 'Move photo 2 earlier' }).focus();
  await page.keyboard.press('Enter');
  await expect(section.getByText('That photo is now photo 1 of 2.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move photo 1 earlier' })).toBeFocused();
  const main = section.getByRole('listitem').filter({ hasText: 'MAIN' });
  await expect(main.getByRole('img')).toHaveAccessibleName('Side view');
  await expect(section.getByRole('listitem').first()).toContainText('MAIN');
  expect((await photos()).map((photo) => photo.id)).toEqual([second!.id, first!.id]);
  await accessible(page);

  await section.getByRole('button', { name: 'Options for photo 2' }).click();
  await page.getByLabel('Replace photo 2').setInputFiles(await picture('newer.jpg', 90));
  await expect.poll(async () => (await photos())[1]!.keyPrefix, { timeout: 30_000 }).not.toBe(first!.keyPrefix);
  await loaded(page, 2);

  if (!(await page.getByRole('button', { name: 'Remove photo 2' }).isVisible())) {
    await section.getByRole('button', { name: 'Options for photo 2' }).click();
  }
  await page.getByRole('button', { name: 'Remove photo 2' }).click();
  await accessible(page);
  await page.getByRole('button', { name: 'Yes, remove photo 2' }).click();
  await expect(section.getByText('Photo removed.')).toBeVisible();
  await loaded(page, 1);

  await expect(page.getByRole('region', { name: 'Publishing' }).getByText('Ready to publish')).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByTestId('undo-toast')).toContainText('Published');
  // At the end of the page, where the bar and the message cover half of no button.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await accessible(page);

  await page.goto('/admin/products?filter=published');
  const card = page.getByRole('row').filter({ hasText: product!.name });
  await expect.poll(() => card.locator('img').evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBe(400);
  await accessible(page);

  await page.goto(path);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'Unpublish' }).click();
  await expect(page.getByTestId('undo-toast')).toContainText('It is a draft again.');
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
});

test('the old addresses lead to their sections, a wrong file is refused and the guide opens once', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const { product } = await seedProduct(db, { tracking: 'count', method: 'piece_rate', tag: owner.id.slice(0, 8), createdBy: owner.id });
  const path = `/admin/products/${product.id}`;
  await signIn(page, owner);

  for (const [old, section] of [
    ['sizes', 'Sizes and stock'],
    ['photos', 'Photos'],
  ] as const) {
    await page.goto(`${path}/${old}`, { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(new RegExp(`${path}#section-${old}$`));
    await expect(page.getByRole('heading', { name: section, exact: true })).toBeInViewport();
  }

  await choose(page).setInputFiles({ name: 'bill.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(photoSection(page).getByRole('alert')).toHaveText(
    'bill.pdf: This file is not a photo (JPEG, PNG or WebP). HEIC and PDF cannot be used.',
  );

  const guide = page.getByRole('dialog', { name: 'How to take a good photo' });
  const takePhoto = photoSection(page).getByText('Take photo', { exact: true });
  await takePhoto.click();
  await expect(guide).toBeVisible();
  await accessible(page);
  await guide.getByRole('button', { name: 'Close' }).click();
  // The second time the camera (here, the file chooser) opens at once, also after a reload.
  await page.reload({ waitUntil: 'networkidle' });
  const chooser = page.waitForEvent('filechooser');
  await takePhoto.click();
  await chooser;
  await expect(guide).toBeHidden();
  await photoSection(page).getByRole('button', { name: 'How to take a good photo' }).click();
  await expect(guide).toBeVisible();
});
