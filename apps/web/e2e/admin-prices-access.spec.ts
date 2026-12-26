/** A Catalog Editor has no way into prices: no menu link, no Prices screen and no select mode. */
import { accessible, expect, heading, menuLink, signIn, test } from './admin-fixtures';
import { expectMode, inMode, MODES } from './admin-prices-helpers';
import { addOwnPerson } from './test-people';

for (const mode of MODES) {
  test(`a Catalog Editor has no way into prices, in ${mode}`, async ({ page, db }) => {
    await inMode(page, mode);
    await signIn(page, await addOwnPerson(db, 'catalog_editor'));
    await expectMode(page, mode);
    await expect(await menuLink(page, 'Products')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Admin menu' }).getByRole('link', { name: 'Prices' })).toHaveCount(0);

    for (const path of ['/admin/prices', '/admin/prices?tab=many', '/admin/prices?tab=offers']) {
      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(page.getByRole('main')).toContainText('Your role does not include this page.');
      await expect(page.getByRole('navigation', { name: 'Price screens' })).toHaveCount(0);
      await accessible(page);
    }

    await page.goto('/admin/products', { waitUntil: 'networkidle' });
    await expect(heading(page, 'Products')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Select', exact: true })).toHaveCount(0);
  });
}
