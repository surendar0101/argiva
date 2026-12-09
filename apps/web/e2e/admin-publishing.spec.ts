/**
 * Publishing a product of each of the four kinds (piece rate or calculator, kept by piece or by
 * count), by the Owner and by a Manager, and what the check screen says when something is missing.
 * Each screen is checked with axe.
 */
import { catalogProducts } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { accessible, expect, signIn, test } from './admin-fixtures';
import { KINDS, seedProduct } from './product-seed';
import { addOwnPerson } from './test-people';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

KINDS.forEach((kind, index) => {
  const who = index % 2 === 0 ? 'owner' : 'manager';
  test(`the ${who} publishes a ${kind.method.replace('_', '-')} product kept by ${kind.tracking}, then takes it back`, async ({ page, db }) => {
    test.slow();
    const person = await addOwnPerson(db, who);
    const { product } = await seedProduct(db, { ...kind, tag: person.id.slice(0, 8), createdBy: person.id, photos: 1 });
    const stored = async () => (await db.select().from(catalogProducts).where(eq(catalogProducts.id, product.id)))[0]!;

    await signIn(page, person);
    await page.goto(`/admin/products/${product.id}/check`);
    await expect(page.getByRole('heading', { name: 'Ready to publish' })).toBeVisible();
    await expect(page.getByText('Product photos: 1.')).toBeVisible();
    await accessible(page);

    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText('Published. Shoppers will not see it until stage 4.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Published', exact: true })).toBeVisible();
    expect(await stored()).toMatchObject({ state: 'published', publishedBy: person.id });
    expect((await stored()).publishedAt).not.toBeNull();
    await accessible(page);

    await page.getByRole('button', { name: 'Unpublish' }).click();
    await expect(page.getByText('Unpublished. It is a draft again.')).toBeVisible();
    expect(await stored()).toMatchObject({ state: 'draft', publishedBy: null, publishedAt: null });
    await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  });
});

test('a product with something missing says what, and offers no Publish button', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const { product } = await seedProduct(db, { ...KINDS[0]!, tag: owner.id.slice(0, 8), createdBy: owner.id, withoutCare: true });
  await signIn(page, owner);
  await page.goto(`/admin/products/${product.id}/check`);
  await expect(page.getByRole('heading', { name: 'Still missing before publishing' })).toBeVisible();
  await expect(page.getByText('Add at least one product photo (step 2).', { exact: false })).toBeVisible();
  await expect(page.getByText('Add care instructions (step 1).')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
  await expect(page.getByText('The Publish button appears here when nothing is missing.')).toBeVisible();
  await accessible(page);
  expect((await db.select().from(catalogProducts).where(eq(catalogProducts.id, product.id)))[0]!.state).toBe('draft');
});
