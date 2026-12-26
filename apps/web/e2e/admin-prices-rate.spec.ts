/** An Owner changes a silver rate, checks the prices it leaves out of date, publishes them, and the shop shows the new one. */
import { catalogProductSizes } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { accessible, expect, heading, signIn, test } from './admin-fixtures';
import { removeSeeded } from './admin-modes-cleanup';
import { expectMode, inMode, MODES, newTag, seedPublished, seedSilver, shopAddress, showOnly } from './admin-prices-helpers';
import { addOwnPerson } from './test-people';

test.afterEach(removeSeeded);

for (const mode of MODES) {
  test(`a rate change reaches the published shop price, in ${mode}`, async ({ page, db }) => {
    test.slow();
    const tag = newTag();
    const silver = await seedSilver(db, tag);
    const [product] = await seedPublished(db, tag, 1, silver.id);
    const owner = await addOwnPerson(db, 'owner');

    // The shop's page is drawn before the change, so what it shows afterwards is not merely a first drawing.
    await page.goto(shopAddress(product!.code), { waitUntil: 'networkidle' });
    await expect(page.getByRole('group', { name: 'Purchase' })).toContainText('₹1,200');

    await inMode(page, mode);
    await signIn(page, owner);
    await page.goto('/admin/prices', { waitUntil: 'networkidle' });
    await expectMode(page, mode);
    const rate = page.getByLabel(`New rate for ${silver.name}, ₹ per gram`);
    // Saved prices that are already out of date open the check; the rates are one step back.
    if (!(await rate.isVisible())) await page.getByRole('button', { name: '1 Rate' }).click();
    await rate.fill('120');
    await expect(page.getByText('+₹20, 20% more')).toBeVisible();
    await expect(page.getByText('Big change. Check it.').first()).toBeVisible();
    await accessible(page);
    await page.getByRole('button', { name: 'Next: check prices' }).click();
    await expect(page.getByRole('button', { name: 'Next: publish' })).toBeVisible();
    await showOnly(page, tag);

    const row = page.getByRole('listitem').filter({ hasText: product!.name });
    await expect(row).toContainText('₹1,200');
    await expect(row).toContainText('₹1,400');
    await expect(row).toContainText('₹200 more');
    await row.getByRole('checkbox').check();
    await accessible(page);
    // Nothing is published before the sheet is confirmed.
    const [before] = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, product!.id));
    expect(before).toMatchObject({ priceFinalPaise: 120000 });

    await page.getByRole('button', { name: 'Next: publish' }).click();
    const sheet = page.getByRole('dialog', { name: 'Publish 1 price?' });
    await expect(sheet).toContainText('Customers see it at once.');
    await accessible(page);
    await sheet.getByRole('button', { name: 'Publish 1 price' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Published 1 price' })).toBeVisible();
    await expect(heading(page, 'Prices')).toBeVisible();
    await expect(row).toHaveCount(0);
    await accessible(page);
    const [after] = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, product!.id));
    expect(after).toMatchObject({ priceFinalPaise: 140000, priceVersion: 2 });

    await page.goto(shopAddress(product!.code), { waitUntil: 'networkidle' });
    // Only the buying box: other products' tiles lower on the page have prices of their own.
    await expect(page.getByRole('group', { name: 'Purchase' })).toContainText('₹1,400');
    await expect(page.getByRole('group', { name: 'Purchase' })).not.toContainText('₹1,200');
  });
}
