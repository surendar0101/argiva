/**
 * Real uploads from the browser to the local photo folder, on a phone and a computer: add, describe,
 * reorder, replace, remove, then publish and unpublish. Each screen is checked with axe.
 */
import AxeBuilder from '@axe-core/playwright';
import { catalogPhotos, catalogPhotoUploads, catalogProducts, catalogProductSizes, categories } from '@argiva/db';
import type { Page } from '@playwright/test';
import { asc, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { expect, signIn, test } from './admin-fixtures';
import { addOwnPerson } from './test-people';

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
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((violation) => ({ rule: violation.id, elements: violation.nodes.map((node) => node.target.join(' ')) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

/** Every photo on screen has really loaded from the staff-only route. */
async function loaded(page: Page, count: number) {
  const images = page.getByRole('region', { name: 'Product photos' }).getByRole('img');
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
  const [category] = await db.select().from(categories).limit(1);
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name: `Photo ring ${tag}`,
      code: `PH-${tag}`.toUpperCase(),
      categoryId: category!.id,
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
  await page.goto(`${path}/photos`);
  await page.waitForLoadState('networkidle');
  await accessible(page);

  // A file that does not reach storage holds no place afterwards.
  const pending = () => db.select().from(catalogPhotoUploads).where(eq(catalogPhotoUploads.productId, product!.id));
  await page.route('**/admin/photo-files/pending/**', (route) => route.abort());
  await page.getByLabel('Add photos', { exact: true }).setInputFiles(await picture('lost.jpg', 10));
  await expect(page.getByRole('main').getByRole('alert')).toContainText('lost.jpg: The photo did not upload completely.');
  expect(await pending()).toEqual([]);
  await page.unroute('**/admin/photo-files/pending/**');

  // Two real photos and a file that is not one: the bad file says why and the others are saved.
  await page
    .getByLabel('Add photos', { exact: true })
    .setInputFiles([
      await picture('first.jpg', 200),
      { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture at all') },
      await picture('second.jpg', 40),
    ]);
  await expect(page.getByText('Added 2 of 3 photos.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('notes.jpg:');
  await loaded(page, 2);
  await accessible(page);
  const [first, second] = await photos();

  await page.getByLabel('Description of photo 2').fill('Side view');
  await page.getByRole('button', { name: 'Save description of photo 2' }).click();
  await expect(page.getByText('Description saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Move photo 2 up' }).click();
  await expect(page.getByText('Order saved. That photo is now photo 1 of 2.')).toBeVisible();
  expect((await photos()).map((photo) => photo.id)).toEqual([second!.id, first!.id]);
  await expect(page.getByRole('button', { name: 'Move photo 1 up' })).toBeFocused();

  await page.getByLabel('Replace photo 2').setInputFiles(await picture('newer.jpg', 90));
  await expect(page.getByText('Replaced photo 2.')).toBeVisible();
  expect((await photos())[1]!.keyPrefix).not.toBe(first!.keyPrefix);
  await loaded(page, 2);

  await page.getByRole('button', { name: 'Remove photo 2' }).click();
  await accessible(page);
  await page.getByRole('button', { name: 'Yes, remove photo 2' }).click();
  await expect(page.getByText('Photo removed.')).toBeFocused();
  await loaded(page, 1);

  await page.getByRole('link', { name: '5 Check and publish' }).click();
  await expect(page.getByRole('heading', { name: 'Ready to publish' })).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published. Shoppers will not see it until stage 4.')).toBeVisible();
  await accessible(page);

  await page.goto('/admin/products?filter=published');
  const card = page.getByRole('listitem', { name: product!.name });
  await expect.poll(() => card.locator('img').evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBe(400);
  await accessible(page);

  await page.goto(`${path}/check`);
  await page.getByRole('button', { name: 'Unpublish' }).click();
  await expect(page.getByText('Unpublished. It is a draft again.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
});
