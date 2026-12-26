/** A Manager changes many prices at once; the Owner approves them as one card. */
import { catalogProductSizes } from '@argiva/db';
import { inArray } from 'drizzle-orm';
import { accessible, expect, signIn, test } from './admin-fixtures';
import { removeSeeded } from './admin-modes-cleanup';
import { expectMode, inMode, MODES, newTag, seedPublished, showOnly } from './admin-prices-helpers';
import { addOwnPerson } from './test-people';

test.afterEach(removeSeeded);

for (const mode of MODES) {
  test(`a Manager changes many prices and the Owner approves them as one card, in ${mode}`, async ({ page, db, openBrowser }) => {
    test.slow();
    const tag = newTag();
    const products = await seedPublished(db, tag, 2);
    const sizes = () =>
      db
        .select()
        .from(catalogProductSizes)
        .where(inArray(catalogProductSizes.productId, products.map((product) => product.id)));
    const manager = await addOwnPerson(db, 'manager');
    const owner = await addOwnPerson(db, 'owner');

    await inMode(page, mode);
    await signIn(page, manager);
    await page.goto('/admin/prices?tab=many', { waitUntil: 'networkidle' });
    await expectMode(page, mode);
    await expect(page.getByRole('link', { name: 'Change many' })).toHaveAttribute('aria-current', 'page');
    await showOnly(page, tag);
    await page.getByRole('button', { name: 'Tick all shown', exact: true }).click();
    await page.getByLabel('Amount').fill('10');
    await page.getByRole('button', { name: '%' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: tag }).filter({ hasText: '₹880' })).toHaveCount(2);
    await accessible(page);
    await page.getByRole('button', { name: 'Send 2 for approval' }).click();
    const sheet = page.getByRole('dialog', { name: 'Send 2 prices for approval?' });
    await expect(sheet).toContainText('Nothing changes until the Owner approves them.');
    await accessible(page);
    await sheet.getByRole('button', { name: 'Send 2 for approval' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Sent 2 for approval' })).toBeVisible();
    await accessible(page);
    // Nothing changed yet.
    expect((await sizes()).map((size) => size.priceFinalPaise)).toEqual([80000, 80000]);

    const theirs = await openBrowser();
    await inMode(theirs, mode);
    await signIn(theirs, owner);
    await expectMode(theirs, mode);
    const card = theirs.getByRole('listitem', { name: new RegExp(`^${manager.name}: 2 prices`) });
    await expect(card).toHaveCount(1);
    await accessible(theirs);
    await card.getByRole('button', { name: 'Approve all 2' }).click();
    const confirm = theirs.getByRole('dialog');
    await accessible(theirs);
    await confirm.getByRole('button', { name: 'Approve 2' }).click();
    await expect(theirs.getByRole('status').filter({ hasText: 'Approved 2 prices.' })).toBeVisible();
    await expect(card).toHaveCount(0);
    expect((await sizes()).map((size) => size.priceFinalPaise)).toEqual([88000, 88000]);
  });
}
