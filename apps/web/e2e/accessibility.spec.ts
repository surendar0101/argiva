import AxeBuilder from '@axe-core/playwright';
import { catalogProductSizes } from '@argiva/db';
import { eq } from 'drizzle-orm';
import type { Page } from '@playwright/test';
import { accessible, expect, test } from './admin-fixtures';
import { addSeedSizes, publishSeed, retireSeed, seedProduct } from './product-seed';
import { addOwnPerson } from './test-people';

// Entrance animations fade text in, which would be measured as low contrast.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const serious = violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      rule: violation.id,
      elements: violation.nodes.map((node) => node.target.join(' ')),
    }));
  expect(serious).toEqual([]);
}

for (const path of [
  '/',
  '/shop',
  '/collections',
  '/collections/chains-and-pendants',
  '/shop?max=1',
  '/products/test-fixed-chain',
  '/products/test-rate-anklet',
  '/cart',
  '/search?q=Test',
  '/contact',
  '/links',
  '/policies/shipping',
]) {
  test(`${path} has no serious accessibility violations`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'networkidle' });
    await expectNoSeriousViolations(page);
  });
}

test('the open cart drawer and a filled cart page have no serious violations', async ({ page }) => {
  await page.goto('/products/test-fixed-chain', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await page.getByRole('button', { name: 'Your bag, 1 item' }).click();
  await expect(page.getByRole('dialog', { name: 'Your bag' })).toBeVisible();
  await expectNoSeriousViolations(page);

  await page.goto('/cart', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Test Fixed Chain' })).toBeVisible();
  await expectNoSeriousViolations(page);
});

// The four kinds of product page, at 390 and 1440 px (the projects), with motion allowed and with it reduced.
const KINDS = [
  { name: 'a piece with sizes', kind: { tracking: 'count', method: 'calculator' }, sizes: ['16 inch', '18 inch'], photos: 2, stock: 2 },
  { name: 'a one-piece product', kind: { tracking: 'piece', method: 'calculator' }, photos: 2, stock: 2 },
  { name: 'a sold-out piece', kind: { tracking: 'count', method: 'calculator' }, photos: 1, stock: 0 },
  { name: 'a piece with no photos', kind: { tracking: 'count', method: 'calculator' }, photos: 0, stock: 2 },
] as const;

for (const motion of ['reduce', 'no-preference'] as const) {
  test.describe(`product pages with motion: ${motion}`, () => {
    test.use({ contextOptions: { reducedMotion: motion } });
    for (const item of KINDS) {
      test(`${item.name} passes axe and does not scroll sideways`, async ({ page, db }) => {
        const person = await addOwnPerson(db, 'owner');
        const seeded = await seedProduct(db, { ...item.kind, tag: `ax${person.id.slice(0, 6)}${Date.now().toString(36)}`, createdBy: person.id, photos: item.photos, showWeight: true });
        if ('sizes' in item) await addSeedSizes(db, seeded, item.sizes);
        if (item.stock === 0) {
          await db.update(catalogProductSizes).set({ quantity: 0 }).where(eq(catalogProductSizes.productId, seeded.product.id));
        }
        await publishSeed(db, seeded.product.id, person.id);
        try {
          await page.goto(`/products/${seeded.product.code.toLowerCase()}`, { waitUntil: 'networkidle' });
          await accessible(page);
        } finally {
          await retireSeed(db, seeded.product.id);
        }
      });
    }
  });
}
