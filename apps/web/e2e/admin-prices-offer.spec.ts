/** One offer on several products, ticked in the product list, to the shop's tiles and product page. */
import { catalogOffers } from '@argiva/db';
import { inArray } from 'drizzle-orm';
import { accessible, expect, signIn, test } from './admin-fixtures';
import { removeSeeded } from './admin-modes-cleanup';
import { expectMode, inMode, MODES, newTag, seedPublished, shopAddress } from './admin-prices-helpers';
import { addOwnPerson } from './test-people';

test.afterEach(removeSeeded);

for (const mode of MODES) {
  test(`an offer on 6 products reaches the shop's tiles and product page, in ${mode}`, async ({ page, db }, info) => {
    test.slow();
    const tag = newTag();
    const products = await seedPublished(db, tag, 6);
    const owner = await addOwnPerson(db, 'owner');

    await inMode(page, mode);
    await signIn(page, owner);
    await page.goto(`/admin/products?q=${tag}`, { waitUntil: 'networkidle' });
    await expectMode(page, mode);
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    // On a phone it is a button; on a computer, the box at the head of the table.
    if (info.project.name === 'phone') await page.getByRole('button', { name: 'Tick all shown' }).click();
    else await page.getByRole('checkbox', { name: 'Tick all shown' }).check();
    const bar = page.getByRole('group', { name: 'Ticked products' });
    await expect(bar).toContainText('6 ticked');
    await accessible(page);

    await bar.getByRole('button', { name: 'Put on offer' }).click();
    const sheet = page.getByRole('dialog', { name: 'Offer on 6 products' });
    await expect(sheet.getByRole('list', { name: 'Preview' }).getByRole('listitem')).toHaveCount(6);
    await expect(sheet.getByRole('list', { name: 'Preview' })).toContainText('₹720');
    await expect(sheet.getByRole('heading', { name: 'How customers will see it' })).toBeVisible();
    // The tile's own frame: the preview list above already says ₹720.
    await expect(sheet.locator('[data-theme]')).toContainText('₹720');
    await accessible(page);
    await sheet.getByRole('button', { name: 'Start offer on 6 products' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Offer saved on 6 products.' })).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await accessible(page);
    const offers = await db
      .select()
      .from(catalogOffers)
      .where(inArray(catalogOffers.productId, products.map((product) => product.id)));
    expect(offers).toHaveLength(6);

    await page.goto(`/search?q=${tag}`, { waitUntil: 'networkidle' });
    for (const product of products) {
      const tile = page.getByRole('main').getByRole('listitem').filter({ hasText: product.name });
      await expect(tile).toContainText('₹720');
      await expect(tile.locator('s')).toContainText('₹800');
    }
    await page.goto(shopAddress(products[0]!.code), { waitUntil: 'networkidle' });
    await expect(page.getByRole('group', { name: 'Purchase' })).toContainText('₹720');
    await expect(page.getByRole('main').locator('s').first()).toContainText('₹800');
  });
}
