/** What each role sees, and a Manager's request that the Owner approves. */
import { changeRequests, silverCategories } from '@argiva/db';
import { eq } from 'drizzle-orm';
import {
  expect,
  forgetCodeTries,
  heading,
  menuLink,
  SENT_FOR_APPROVAL,
  sendNewCategory,
  signIn,
  test,
} from './admin-fixtures';
import { addOwnPerson, personByEmail, SEEDED_PEOPLE } from './test-people';

const MENUS = [
  { who: 'owner', menu: ['Today', 'Products', 'Prices', 'Categories', 'Size lists and tags', 'Settings', 'People', 'History', 'Practice', 'Help'], refused: [] },
  {
    who: 'manager',
    menu: ['Today', 'Products', 'Prices', 'Categories', 'Size lists and tags', 'History', 'Practice', 'Help'],
    refused: ['/admin/settings', '/admin/staff'],
  },
  {
    who: 'editor',
    menu: ['Today', 'Products', 'Categories', 'Practice', 'Help'],
    refused: ['/admin/settings', '/admin/staff', '/admin/prices', '/admin/history', '/admin/lists', '/admin/categories/new', '/admin/categories/templates/new'],
  },
] as const;

for (const { who, menu, refused } of MENUS) {
  test(`the ${who}'s menu lists only their pages, and other pages are refused`, async ({ page, db }) => {
    const { id } = await personByEmail(db, SEEDED_PEOPLE[who].email);
    await forgetCodeTries(db, id);
    await signIn(page, { ...SEEDED_PEOPLE[who], id });

    // On a phone the entries beyond the first three are under More.
    await menuLink(page, 'Today');
    // A phone's bar also has "Add" after its second entry.
    const phone = page.viewportSize()!.width < 768;
    await expect(page.getByRole('navigation', { name: 'Admin menu' }).getByRole('link')).toHaveText(
      phone ? [...menu.slice(0, 2), 'Add', ...menu.slice(2)] : [...menu],
    );
    for (const path of refused) {
      await page.goto(path);
      await expect(heading(page, 'You cannot open this page'), path).toBeVisible();
      await expect(page.getByRole('main').locator('form'), path).toHaveCount(0);
    }
  });
}

test('a Catalog Editor can look at categories but not change them', async ({ page, db }) => {
  const editor = await addOwnPerson(db, 'catalog_editor');
  const name = `Looked at ${editor.id.slice(0, 8)}`;
  await db.insert(silverCategories).values({ name, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines: [] });
  await signIn(page, editor);

  await page.goto('/admin/categories');
  await expect(page.getByRole('link', { name: 'Add a category' })).toHaveCount(0);
  await page.getByRole('link', { name, exact: true }).click();
  await expect(heading(page, name)).toBeVisible();
  await expect(page.getByRole('main').locator('input, select, textarea')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Save/ })).toHaveCount(0);
});

test('a Manager asks for a category and the Owner approves it', async ({ page, db, openBrowser }) => {
  const manager = await addOwnPerson(db, 'manager');
  const owner = await addOwnPerson(db, 'owner');
  const name = `Requested ${manager.id.slice(0, 8)}`;
  const stored = () => db.select().from(silverCategories).where(eq(silverCategories.name, name));

  await signIn(page, manager);
  await sendNewCategory(page, name, '123.45');
  await expect(page.getByRole('status').filter({ hasText: SENT_FOR_APPROVAL })).toBeVisible();
  expect(await stored()).toEqual([]);

  const theirs = await openBrowser();
  await signIn(theirs, owner);
  const request = theirs.getByRole('listitem').filter({ has: theirs.getByRole('heading', { name: `New category: ${name}` }) });
  await expect(request).toContainText(`Asked by ${manager.name}`);
  await expect(request).toContainText('₹123.45');
  await expect(request.getByRole('button', { name: `Approve the change to ${name}` })).toBeEnabled();
  await request.getByRole('button', { name: `Approve the change to ${name}` }).click();

  await expect(theirs.getByRole('status').filter({ hasText: 'Approved. The change applies now.' })).toBeVisible();
  await expect(request).toHaveCount(0);
  expect(await stored()).toMatchObject([{ ratePaisePerGram: 12345 }]);
  const decided = await db.select().from(changeRequests).where(eq(changeRequests.requestedBy, manager.id));
  expect(decided).toMatchObject([{ status: 'approved', decidedBy: owner.id }]);

  await page.goto('/admin/categories');
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
});
