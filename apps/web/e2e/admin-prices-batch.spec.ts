/** A Manager changes many prices at once, or a silver rate over two sends; the Owner approves them as one card. */
import { catalogProductSizes, changeRequests } from '@argiva/db';
import { eq, inArray } from 'drizzle-orm';
import { accessible, expect, signIn, test } from './admin-fixtures';
import { removeLater, removeSeeded } from './admin-modes-cleanup';
import { expectMode, inMode, MODES, newTag, seedPublished, seedSilver, shopAddress, showOnly } from './admin-prices-helpers';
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

test('a Manager sends a new silver rate twice and the Owner approves both sends as one card', async ({ page, db, openBrowser }) => {
  test.slow();
  const tag = newTag();
  const silver = await seedSilver(db, tag);
  removeLater(async () => {
    await db.delete(changeRequests).where(eq(changeRequests.targetId, silver.id));
  });
  const [first, second] = await seedPublished(db, tag, 2, silver.id);
  const manager = await addOwnPerson(db, 'manager');
  const owner = await addOwnPerson(db, 'owner');

  await signIn(page, manager);
  await page.goto('/admin/prices', { waitUntil: 'networkidle' });
  const rate = page.getByLabel(`New rate for ${silver.name}, ₹ per gram`);
  // Prices other tests left out of date open the check; the rates are one step back.
  const checkAt120 = async () => {
    if (!(await rate.isVisible())) await page.getByRole('button', { name: '1 Rate' }).click();
    await rate.fill('120');
    await page.getByRole('button', { name: 'Next: check prices' }).click();
    await expect(page.getByRole('button', { name: 'Next: send for approval' })).toBeVisible();
    await showOnly(page, tag);
  };
  const tick = (name: string) => page.getByRole('listitem').filter({ hasText: name }).getByRole('checkbox');
  const send = async () => {
    await page.getByRole('button', { name: 'Next: send for approval' }).click();
    await page.getByRole('dialog', { name: 'Send 1 price for approval?' }).getByRole('button', { name: 'Send 1 for approval' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Sent 1 for approval' })).toBeVisible();
  };

  await checkAt120();
  await tick(first!.name).check();
  await send();
  if (!(await rate.isVisible())) await page.getByRole('button', { name: '1 Rate' }).click();
  await expect(page.getByText('₹120 already waiting')).toBeVisible();
  await accessible(page);
  await checkAt120();
  await tick(second!.name).check();
  await send();

  const theirs = await openBrowser();
  await signIn(theirs, owner);
  const card = theirs.getByRole('listitem', { name: new RegExp(`^${manager.name}: 2 prices`) });
  await expect(card).toContainText(`${silver.name}: ₹100 → ₹120`);
  await card.getByRole('button', { name: 'Approve all 2' }).click();
  await theirs.getByRole('dialog').getByRole('button', { name: 'Approve 2' }).click();
  await expect(theirs.getByRole('status').filter({ hasText: 'Approved 2 prices.' })).toBeVisible();
  await expect(card).toHaveCount(0);

  for (const product of [first!, second!]) {
    await page.goto(shopAddress(product.code), { waitUntil: 'networkidle' });
    await expect(page.getByRole('group', { name: 'Purchase' })).toContainText('₹1,400');
  }
});
