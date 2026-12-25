/**
 * Requests made straight to the server actions, without the screen or its buttons. The Owner's
 * own request is caught on its way out and then sent by other people, exactly as the page would
 * send it. Each must be refused and change nothing; at the end the same request from the Owner
 * works, which shows the earlier ones were real requests that could have changed something.
 */
import {
  catalogProducts,
  catalogProductSizes,
  changeRequests,
  silverCategories,
  sizeLists,
  users,
} from '@argiva/db';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { expect, openForm, SENT_FOR_APPROVAL, sendNewCategory, signIn, test } from './admin-fixtures';
import { captureAction, expectRefused, passwordOnly, send, signedIn } from './admin-requests';
import { addOwnPerson, type TestDatabase, type TestPerson } from './test-people';
import { shopCategory } from './product-seed';

const people = async (db: TestDatabase) => ({
  owner: await addOwnPerson(db, 'owner'),
  manager: await addOwnPerson(db, 'manager'),
  editor: await addOwnPerson(db, 'catalog_editor'),
});

test('only the signed-in Owner, past the code step, can approve a request', async ({ page, db, openBrowser }) => {
  // Several sign-ins in several browsers.
  test.slow();
  const { owner, manager, editor } = await people(db);
  const name = `Forbidden approval ${manager.id.slice(0, 8)}`;
  const asManager = await signedIn(openBrowser, manager);
  await sendNewCategory(asManager, name);
  await expect(asManager.getByRole('status').filter({ hasText: SENT_FOR_APPROVAL })).toBeVisible();

  await signIn(page, owner);
  const action = await captureAction(page, page.getByRole('button', { name: `Approve the change to ${name}` }));

  const unchanged = async () => {
    expect(await db.select().from(silverCategories).where(eq(silverCategories.name, name))).toEqual([]);
    expect(await db.select().from(changeRequests).where(eq(changeRequests.requestedBy, manager.id))).toMatchObject([
      { status: 'pending', decidedBy: null },
    ]);
  };
  await expectRefused(
    action,
    {
      wrongRoles: [
        { who: 'the Manager who asked', page: asManager },
        { who: 'a Catalog Editor', page: await signedIn(openBrowser, editor) },
      ],
      withoutCode: await passwordOnly(openBrowser, owner),
      stranger: await openBrowser(),
    },
    unchanged,
  );

  expect((await send(page, action)).text).toContain('Approved. The change applies now.');
  expect(await db.select().from(silverCategories).where(eq(silverCategories.name, name))).toHaveLength(1);
});

test('only the signed-in Owner, past the code step, can add a person', async ({ page, db, openBrowser }) => {
  // Several sign-ins in several browsers.
  test.slow();
  const { owner, manager, editor } = await people(db);
  const email = `added-${owner.id.slice(0, 8)}@e2e.argiva.test`;
  await signIn(page, owner);
  await openForm(page, '/admin/staff', 'Add person');
  await page.getByLabel('Name', { exact: true }).fill('Added by request');
  await page.getByLabel('Email', { exact: true }).fill(email);
  const action = await captureAction(page, page.getByRole('button', { name: 'Add person' }));

  const added = () => db.select().from(users).where(eq(users.email, email));
  await expectRefused(
    action,
    {
      wrongRoles: [
        { who: 'a Manager', page: await signedIn(openBrowser, manager) },
        { who: 'a Catalog Editor', page: await signedIn(openBrowser, editor) },
      ],
      withoutCode: await passwordOnly(openBrowser, owner),
      stranger: await openBrowser(),
    },
    async () => expect(await added()).toEqual([]),
  );

  expect((await send(page, action)).status).toBe(200);
  expect(await added()).toHaveLength(1);
});

test('a Catalog Editor, or anyone not past the code step, cannot save a category', async ({ page, db, openBrowser }) => {
  // Several sign-ins in several browsers.
  test.slow();
  const { owner, editor } = await people(db);
  const name = `Forbidden save ${owner.id.slice(0, 8)}`;
  await signIn(page, owner);
  await openForm(page, '/admin/categories/new', 'Save category');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Silver rate per gram (rupees)').fill('100');
  await page.getByLabel('Purity', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Finish', { exact: true }).selectOption({ index: 1 });
  const action = await captureAction(page, page.getByRole('button', { name: 'Save category' }));

  const saved = () => db.select().from(silverCategories).where(eq(silverCategories.name, name));
  await expectRefused(
    action,
    {
      wrongRoles: [{ who: 'a Catalog Editor', page: await signedIn(openBrowser, editor) }],
      withoutCode: await passwordOnly(openBrowser, owner),
      stranger: await openBrowser(),
    },
    async () => {
      expect(await saved()).toEqual([]);
      expect(await db.select().from(changeRequests).where(eq(changeRequests.requestedBy, editor.id))).toEqual([]);
    },
  );

  expect((await send(page, action)).text).toContain('Saved. The change applies now.');
  expect(await saved()).toHaveLength(1);
});

test('direct requests about products and lists are refused to those who may not', async ({ page, db, openBrowser }) => {
  // Several sign-ins in several browsers, and several requests.
  test.slow();
  const { owner, manager, editor } = await people(db);
  const tag = owner.id.slice(0, 8);
  const name = `Forbidden product ${tag}`;
  const listName = `Forbidden list ${tag}`;
  const category = await shopCategory(db);
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name,
      code: `FB-${tag}`.toUpperCase(),
      categoryId: category.id,
      tracking: 'count',
      method: 'piece_rate',
      purity: '92.5',
      finish: 'plain',
      state: 'published',
    })
    .returning();
  await db.insert(catalogProductSizes).values({ productId: product!.id });
  const stored = async () => (await db.select().from(catalogProducts).where(eq(catalogProducts.id, product!.id)))[0]!;
  const price = async () =>
    (await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, product!.id)))[0]!
      .priceBeforeGstPaise;
  const requestsBy = (person: TestPerson) =>
    db.select().from(changeRequests).where(eq(changeRequests.requestedBy, person.id));
  const lists = () => db.select().from(sizeLists).where(eq(sizeLists.name, listName));

  await signIn(page, owner);
  const asManager = await signedIn(openBrowser, manager);
  const asEditor = await signedIn(openBrowser, editor);
  const asEditorOnly = [{ who: 'a Catalog Editor', page: asEditor }];
  const others = { withoutCode: await passwordOnly(openBrowser, owner), stranger: await openBrowser() };

  // Setting a price: the Owner saves it, a Manager only asks, a Catalog Editor neither.
  await page.goto(`/admin/products/${product!.id}/price`, { waitUntil: 'networkidle' });
  await page.getByLabel('Price of One size in rupees, before GST').fill('450');
  const setPrice = await captureAction(page, page.getByRole('button', { name: 'Save price for One size' }));
  await expectRefused(setPrice, { wrongRoles: asEditorOnly, ...others }, async () => {
    expect(await price()).toBeNull();
    expect(await requestsBy(editor)).toEqual([]);
  });
  expect((await send(asManager, setPrice)).text).toContain('Sent for approval.');
  expect(await price()).toBeNull();
  expect(await requestsBy(manager)).toMatchObject([{ status: 'pending' }]);
  expect((await send(page, setPrice)).text).toContain('Saved. The change applies now.');
  expect(await price()).toBe(45000);

  // The details of a published product: a Catalog Editor may edit drafts, but not this.
  await page.goto(`/admin/products/${product!.id}`, { waitUntil: 'networkidle' });
  // The page saves each field by itself, through its own address.
  const sent = page.waitForRequest((request) => request.url().endsWith('/api/admin/products/field'));
  await page.getByLabel('Name', { exact: true }).fill(`${name} renamed`);
  const save = (await sent).postDataJSON() as { person: string };
  await expect.poll(async () => (await stored()).name).toBe(`${name} renamed`);
  // The same save from a Catalog Editor, under their own name, is refused.
  const theirs = await asEditor.request.post('/api/admin/products/field', {
    headers: { origin: new URL(page.url()).origin, 'content-type': 'application/json' },
    data: { ...save, person: editor.id, base: `${name} renamed`, value: `${name} taken`, token: randomUUID() },
  });
  expect(await theirs.json()).toMatchObject({ status: 'refused' });
  expect((await stored()).name).toBe(`${name} renamed`);

  // Archiving.
  await page.goto(`/admin/products/${product!.id}`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'More actions' }).click();
  const archive = await captureAction(page, page.getByRole('dialog', { name: 'More actions' }).getByRole('button', { name: 'Archive' }));
  await expectRefused(archive, { wrongRoles: asEditorOnly, ...others }, async () => {
    expect((await stored()).state).toBe('published');
  });
  expect((await send(page, archive)).text).toContain('Archived.');
  expect((await stored()).state).toBe('archived');

  // The lists.
  await page.goto('/admin/lists', { waitUntil: 'networkidle' });
  const fresh = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'New size list' }) });
  await fresh.getByLabel('Name of the list').fill(listName);
  await fresh.getByRole('button', { name: 'Add a size' }).click();
  await fresh.getByLabel('Size 1', { exact: true }).fill('6');
  const addList = await captureAction(page, fresh.getByRole('button', { name: 'Add size list' }));
  await expectRefused(addList, { wrongRoles: asEditorOnly, ...others }, async () => expect(await lists()).toEqual([]));
  expect((await send(page, addList)).status).toBe(200);
  expect(await lists()).toHaveLength(1);
});
