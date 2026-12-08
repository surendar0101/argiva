/**
 * Requests made straight to the server actions, without the screen or its buttons. The Owner's
 * own request is caught on its way out and then sent by other people, exactly as the page would
 * send it. Each must be refused and change nothing; at the end the same request from the Owner
 * works, which shows the earlier ones were real requests that could have changed something.
 */
import {
  catalogProducts,
  catalogProductSizes,
  categories,
  changeRequests,
  silverCategories,
  sizeLists,
  users,
} from '@argiva/db';
import type { Locator, Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import {
  expect,
  openForm,
  SENT_FOR_APPROVAL,
  sendNewCategory,
  signIn,
  submitSignIn,
  test,
} from './admin-fixtures';
import { addOwnPerson, type TestDatabase, type TestPerson } from './test-people';

interface CapturedAction {
  url: string;
  headers: Record<string, string>;
  body: Buffer;
}

/** The server action request that pressing `button` sends. It is stopped before it leaves. */
async function captureAction(page: Page, button: Locator): Promise<CapturedAction> {
  await expect(button).toBeEnabled();
  let captured: CapturedAction | undefined;
  await page.route('**/admin**', async (route) => {
    const request = route.request();
    const headers = await request.allHeaders();
    if (request.method() !== 'POST' || !headers['next-action']) return route.continue();
    // The sender brings their own cookies and address.
    const kept = Object.entries(headers).filter(
      ([name]) => !name.startsWith(':') && !['cookie', 'content-length', 'host', 'x-forwarded-for'].includes(name),
    );
    captured = { url: request.url(), headers: Object.fromEntries(kept), body: request.postDataBuffer()! };
    return route.abort();
  });
  await button.click();
  await expect.poll(() => captured?.body.length ?? 0).toBeGreaterThan(0);
  // The page may still be fetching other things (links read in advance), each held by the handler
  // above until its headers are read. Wait for those: plain `unroute` lets them go at once, and the
  // handler's own `continue` then fails the test with "Route is already handled".
  await page.unrouteAll({ behavior: 'wait' });
  return captured!;
}

/** Sends the caught request with this browser's cookies. */
async function send(as: Page, action: CapturedAction) {
  const response = await as.request.post(action.url, {
    headers: { ...action.headers, origin: new URL(action.url).origin },
    data: action.body,
    maxRedirects: 0,
  });
  return { status: response.status(), redirect: response.headers()['x-action-redirect'], text: await response.text() };
}

interface Senders {
  /** Signed in fully, but their role may not do this. */
  wrongRoles: { who: string; page: Page }[];
  /** A person whose role may do this, signed in with the password only. */
  withoutCode: Page;
  /** Nobody signed in. */
  stranger: Page;
}

async function expectRefused(action: CapturedAction, senders: Senders, unchanged: () => Promise<void>) {
  for (const { who, page } of senders.wrongRoles) {
    const answer = await send(page, action);
    expect(answer.status, who).toBe(200);
    expect(answer.text, who).toContain('Your role does not allow this.');
    await unchanged();
  }
  const half = await send(senders.withoutCode, action);
  await unchanged();
  expect(half.redirect, 'without the code step').toMatch(/^\/admin\/code(;|$)/);
  const none = await send(senders.stranger, action);
  expect(none.redirect, 'signed out').toMatch(/^\/admin\/sign-in(;|$)/);
  await unchanged();
}

async function signedIn(openBrowser: () => Promise<Page>, person: TestPerson) {
  const page = await openBrowser();
  await signIn(page, person);
  return page;
}

/**
 * The same Owner in a second browser that has not entered a code. Where the screens send them is
 * left to the sign-in tests; here only the answer to the request counts.
 */
async function passwordOnly(openBrowser: () => Promise<Page>, person: TestPerson) {
  const page = await openBrowser();
  await submitSignIn(page, person.email, person.password);
  await expect(page).not.toHaveURL(/sign-in/);
  return page;
}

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
  const [category] = await db.select().from(categories).limit(1);
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name,
      code: `FB-${tag}`.toUpperCase(),
      categoryId: category!.id,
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
  await page.getByLabel('Name', { exact: true }).fill(`${name} renamed`);
  const rename = await captureAction(page, page.getByRole('button', { name: 'Save details' }));
  expect((await send(asEditor, rename)).text).toContain('You do not have permission to do this.');
  expect((await stored()).name).toBe(name);
  expect((await send(page, rename)).text).toContain('Details saved.');
  expect((await stored()).name).toBe(`${name} renamed`);

  // Archiving.
  await page.goto(`/admin/products/${product!.id}/check`, { waitUntil: 'networkidle' });
  const archive = await captureAction(page, page.getByRole('button', { name: 'Archive' }));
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
