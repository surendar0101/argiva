/**
 * The product page saving by itself in a real browser: two people, a lost connection, a sign-in that
 * ends, another person on the same device, going back, signing out, two tabs, leaving during a save,
 * the save address, and every sheet for accessibility.
 */
import { auditLogs, catalogProducts, sessions } from '@argiva/db';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { accessible, expect, forgetCodeTries, heading, signIn, signOut, test, violationsOn } from './admin-fixtures';
import { retireSeed, seedProduct } from './product-seed';
import { addOwnPerson, type TestDatabase, type TestPerson } from './test-people';

const FIELD = '**/api/admin/products/field';
/** Set to a folder to have the sheets photographed. */
const SHOTS = process.env.SHOTS;

async function draft(db: TestDatabase, person: TestPerson) {
  const tag = randomBytes(5).toString('hex');
  const { product } = await seedProduct(db, { tag, tracking: 'count', method: 'piece_rate', createdBy: person.id, priced: false });
  return product;
}
const stored = async (db: TestDatabase, id: string) => (await db.select().from(catalogProducts).where(eq(catalogProducts.id, id)))[0]!;

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true }).and(page.locator('input, textarea, select'));
const status = (page: Page) => page.getByTestId('save-status');
const sheet = (page: Page) => page.getByRole('dialog');

async function open(page: Page, id: string) {
  await page.goto(`/admin/products/${id}`, { waitUntil: 'networkidle' });
  await expect(field(page, 'Name')).toBeEnabled();
}

async function type(page: Page, label: string, value: string) {
  await field(page, label).fill(value);
  await field(page, label).blur();
}

/** What the device keeps, read from its own database. */
const kept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ person: string; value: unknown }[]>((resolve) => {
        const request = indexedDB.open('argiva.admin.kept', 1);
        request.onupgradeneeded = () => void request.result.createObjectStore('changes', { keyPath: 'key' });
        request.onsuccess = () => {
          const all = request.result.transaction('changes').objectStore('changes').getAll();
          all.onsuccess = () => {
            resolve(all.result as { person: string; value: unknown }[]);
            request.result.close();
          };
        };
      }),
  );

/** A change kept for nobody's page, to see whether something clears the device. */
const keepSomething = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('argiva.admin.kept', 1);
        request.onupgradeneeded = () => void request.result.createObjectStore('changes', { keyPath: 'key' });
        request.onsuccess = () => {
          const transaction = request.result.transaction('changes', 'readwrite');
          transaction.objectStore('changes').put({ key: 'left', person: 'left', space: 'real', productId: 'x', value: 'left', order: 1 });
          transaction.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
  );

/** Ends every sign-in of this person, as a sign-in running out would. */
const endSignIn = (db: TestDatabase, person: TestPerson) => db.delete(sessions).where(eq(sessions.userId, person.id));

/** Signs in again in a second tab of the same browser. */
async function signInAgain(db: TestDatabase, context: BrowserContext, person: TestPerson, opened?: Page) {
  await forgetCodeTries(db, person.id);
  const tab = opened ?? (await context.newPage());
  // A code already used is refused: wait for the next one.
  await tab.waitForTimeout(31_000);
  await signIn(tab, person);
  await tab.close();
}

/** Saves are answered only when the test lets them go. */
async function holdSaves(page: Page) {
  const held: (() => Promise<void>)[] = [];
  let open = false;
  await page.route(FIELD, async (route) => {
    if (open) return route.continue();
    held.push(() => route.continue());
  });
  return {
    count: () => held.length,
    async release() {
      open = true;
      for (const go of held.splice(0)) await go();
    },
  };
}

test('two people: different fields merge, and the same field asks, with each choice', async ({ page, db, openBrowser, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  const product = await draft(db, owner);
  await signIn(page, owner);
  const other = await openBrowser();
  await signIn(other, manager);
  await open(page, product.id);
  await open(other, product.id);

  await type(page, 'Name', `${product.name} wide`);
  await expect(status(page)).toHaveText('All changes saved');
  await type(other, 'Care', 'Wipe with a soft cloth.');
  await expect(other.getByText(`${owner.name} changed Name just now.`)).toBeVisible();
  await expect(sheet(other)).toHaveCount(0);
  await expect(field(other, 'Name')).toHaveValue(`${product.name} wide`);
  expect(await stored(db, product.id)).toMatchObject({ name: `${product.name} wide`, careInstructions: 'Wipe with a soft cloth.' });

  const clash = async (round: string) => {
    await open(page, product.id);
    await open(other, product.id);
    await type(page, 'Description', `The owner wrote ${round}.`);
    await expect(status(page)).toHaveText('All changes saved');
    await type(other, 'Description', `The manager wrote ${round}.`);
    await expect(sheet(other)).toHaveAccessibleName(`${owner.name} changed this just now`);
    // The differing word of each side is marked in the text a screen reader hears.
    await expect(sheet(other)).toContainText(`The (differs: owner) wrote ${round}.`);
    await expect(sheet(other)).toContainText(`The (differs: manager) wrote ${round}.`);
  };

  await clash('first');
  await sheet(other).getByRole('button', { name: 'Keep mine' }).click();
  await expect(sheet(other)).toHaveCount(0);
  await expect.poll(async () => (await stored(db, product.id)).description).toBe('The manager wrote first.');

  await clash('second');
  await sheet(other).getByRole('button', { name: 'Use theirs' }).click();
  await expect(field(other, 'Description')).toHaveValue('The owner wrote second.');
  expect((await stored(db, product.id)).description).toBe('The owner wrote second.');

  await clash('third');
  await sheet(other).getByRole('button', { name: 'Copy mine' }).click();
  await expect(sheet(other).getByText(/^(Copied\.|Could not copy\.)/)).toBeVisible();
  // Escape closes it, the focus goes back to the field, and it can be asked for again.
  await other.keyboard.press('Escape');
  await expect(sheet(other)).toHaveCount(0);
  await expect(field(other, 'Description')).toBeFocused();
  await expect(field(other, 'Description')).toHaveValue('The manager wrote third.');
  await other.getByRole('button', { name: 'Compare' }).click();
  await expect(sheet(other)).toContainText('The (differs: owner) wrote third.');
});

test('a lost connection keeps the change, and it is saved when the connection is back', async ({ page, db, context }) => {
  const owner = await addOwnPerson(db, 'owner');
  const product = await draft(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  await context.setOffline(true);
  await type(page, 'Name', 'Typed offline');
  await expect(status(page)).toContainText('You are offline.');
  await expect.poll(async () => (await kept(page)).map((row) => row.value)).toEqual(['Typed offline']);
  await context.setOffline(false);
  await expect(status(page)).toHaveText('All changes saved');
  expect((await stored(db, product.id)).name).toBe('Typed offline');
  expect(await kept(page)).toEqual([]);
});

test('a sign-in that ends during an edit keeps the change, and signing in again saves it', async ({ page, db, context }) => {
  test.setTimeout(90_000);
  const owner = await addOwnPerson(db, 'owner');
  const product = await draft(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  await endSignIn(db, owner);
  await type(page, 'Name', 'Typed after the end');
  await expect(sheet(page)).toContainText('Your sign-in ended. Your 1 change is kept.');
  const [tab] = await Promise.all([context.waitForEvent('page'), sheet(page).getByRole('link', { name: 'Sign in again' }).click()]);
  await expect(heading(tab, 'Sign in')).toBeVisible();
  await signInAgain(db, context, owner, tab);
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(status(page)).toHaveText('All changes saved');
  await expect(sheet(page)).toHaveCount(0);
  expect((await stored(db, product.id)).name).toBe('Typed after the end');
});

test('coming back to a page where a price waits, signed out or offline, keeps what is typed', async ({ page, db, context }) => {
  const manager = await addOwnPerson(db, 'manager');
  const tag = randomBytes(5).toString('hex');
  const { product } = await seedProduct(db, { tag, tracking: 'piece', method: 'piece_rate', createdBy: manager.id, priced: false });
  await signIn(page, manager);
  await open(page, product.id);
  await page.getByLabel(/^Price of /).first().fill('950');
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByText(/waiting for the Owner/).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  // A row that only a button saves: held on the page and nowhere else.
  const typed = page.getByLabel('Weights in grams');
  await typed.fill('4.2, 4.5');
  const comeBack = () => page.evaluate(() => void window.dispatchEvent(new Event('focus')));

  await context.setOffline(true);
  await comeBack();
  await page.waitForTimeout(2_000);
  await expect(typed).toHaveValue('4.2, 4.5');
  await context.setOffline(false);

  await endSignIn(db, manager);
  const answered = page.waitForResponse(FIELD);
  await comeBack();
  await answered;
  await page.waitForTimeout(2_000);
  await expect(page).toHaveURL(new RegExp(`/admin/products/${product.id}`));
  await expect(typed).toHaveValue('4.2, 4.5');
});

test('another person on the same device sees nothing that was kept', async ({ page, db, context }) => {
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  const product = await draft(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  await endSignIn(db, owner);
  await type(page, 'Name', 'Private words of the first');
  await expect(sheet(page)).toBeVisible();
  await expect.poll(async () => (await kept(page)).length).toBe(1);

  await context.clearCookies();
  const second = await context.newPage();
  await signIn(second, manager);
  await open(second, product.id);
  await expect(field(second, 'Name')).toHaveValue(product.name);
  expect(await kept(second)).toEqual([]);

  await expect(status(page)).toHaveText('Someone else signed in on this device. Reload this page.');
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole('textbox')).toHaveCount(0);
  expect(await page.content()).not.toContain('Private words of the first');
});

test('Back to products and the browser’s Back both show the new name, also from a step page', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const product = await draft(db, owner);
  await signIn(page, owner);
  const list = `/admin/products?q=${product.code}`;
  const row = (name: string) => page.getByRole('link', { name, exact: true });
  await page.goto(list, { waitUntil: 'networkidle' });
  await row(product.name).click();
  await expect(field(page, 'Name')).toBeEnabled();

  await field(page, 'Name').fill('Renamed once');
  await page.getByRole('link', { name: 'Back to products' }).click();
  await expect(row('Renamed once')).toBeVisible();

  await row('Renamed once').click();
  await expect(field(page, 'Name')).toBeEnabled();
  await type(page, 'Name', 'Renamed twice');
  await expect(status(page)).toHaveText('All changes saved');
  await page.goBack();
  await expect(row('Renamed twice')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`q=${product.code}`));

  await row('Renamed twice').click();
  await expect(field(page, 'Name')).toBeEnabled();
  await type(page, 'Name', 'Renamed thrice');
  await expect(status(page)).toHaveText('All changes saved');
  await page.locator('summary').filter({ hasText: 'More details' }).click();
  await page.getByRole('link', { name: 'Offers and charges' }).click();
  await expect(page).toHaveURL(/\/price$/);
  await page.goBack();
  await expect(field(page, 'Name')).toHaveValue('Renamed thrice');
  await expect(heading(page, 'Renamed thrice')).toBeVisible();
});

test('signing out asks about an unsaved change, and clears what the device keeps once confirmed', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const product = await draft(db, owner);
  const taken = await draft(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  await type(page, 'Code', taken.code);
  await expect(page.getByTestId('state-code')).toContainText('Not saved.');
  await expect.poll(async () => (await kept(page)).length).toBe(1);
  await page.goto('/admin');
  await signOut(page);
  const asked = page.getByRole('dialog', { name: '1 change is not saved' });
  await expect(asked).toContainText('Signing out removes it from this device.');
  expect(await violationsOn(page)).toEqual([]);
  await asked.getByRole('button', { name: 'Stay' }).click();
  await expect(asked).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin$/);
  expect(await kept(page)).toHaveLength(1);
  // The "You" sheet is still open under it.
  await page.getByRole('button', { name: 'Sign out' }).click();
  await asked.getByRole('button', { name: 'Sign out anyway' }).click();
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await expect.poll(async () => (await kept(page)).length).toBe(0);
});

test('signing out before the page’s scripts have loaded clears the device once', async ({ page, db, context }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  await keepSomething(page);
  // The same browser, on a page whose scripts never arrive.
  const plain = await context.newPage();
  await plain.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
  await plain.goto('/admin');
  await plain.locator('summary[aria-label^="You, "]').filter({ visible: true }).click();
  await plain.getByRole('button', { name: 'Sign out' }).filter({ visible: true }).click();
  await expect(plain).toHaveURL(/\/admin\/sign-in$/);
  await plain.unroute(/\/_next\/static\/.*\.js/);
  await plain.reload({ waitUntil: 'networkidle' });
  await expect.poll(async () => (await kept(plain)).length).toBe(0);

  await expect.poll(async () => (await context.cookies()).filter((cookie) => cookie.path === '/admin')).toEqual([]);
  await keepSomething(plain);
  await plain.reload({ waitUntil: 'networkidle' });
  expect(await kept(plain)).toHaveLength(1);
});

test('a link to the sign-in page saying someone signed out clears nothing', async ({ page }) => {
  await page.goto('/admin/sign-in');
  await keepSomething(page);
  await page.goto('/admin/sign-in?signedOut=1', { waitUntil: 'networkidle' });
  expect(await kept(page)).toHaveLength(1);
});

test('two tabs: the second is told of the first’s unsaved change, and takes it up when the first closes', async ({ page, db, context }) => {
  const owner = await addOwnPerson(db, 'owner');
  const product = await draft(db, owner);
  const taken = await draft(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  await type(page, 'Code', taken.code);
  await expect(page.getByTestId('state-code')).toContainText('Not saved.');
  expect(await page.evaluate(async () => (await navigator.locks.query()).held?.map((lock) => lock.name))).toHaveLength(1);

  const second = await context.newPage();
  await open(second, product.id);
  await expect(status(second)).toHaveText('You have changes to this product open in another tab.');
  await expect(field(second, 'Code')).toHaveValue(product.code);
  await page.close();
  await expect(field(second, 'Code')).toHaveValue(taken.code);
  await expect(second.getByTestId('state-code')).toContainText('Not saved.');
});

test('leaving during a save asks, and closing the tab would ask', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const product = await draft(db, owner);
  await signIn(page, owner);
  await page.goto(`/admin/products?q=${product.code}`, { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: product.name, exact: true }).click();
  await expect(field(page, 'Name')).toBeEnabled();
  const asksToClose = () =>
    page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
  expect(await asksToClose()).toBe(false);
  // The section strip, on a phone, adds no step for Back to take.
  const strip = page.getByRole('navigation', { name: 'Sections' });
  if (await strip.isVisible()) {
    const steps = await page.evaluate(() => window.history.length);
    await strip.getByRole('link', { name: /^Price/ }).click();
    await expect(page.locator('#section-price-title')).toBeFocused();
    await expect(page.locator('#section-price-title')).toBeInViewport();
    expect(await page.evaluate(() => window.history.length)).toBe(steps);
    await expect(page).toHaveURL(new RegExp(`/admin/products/${product.id}$`));
  }

  const saves = await holdSaves(page);
  await type(page, 'Name', 'Slow to save');
  await expect.poll(() => saves.count()).toBe(1);
  expect(await asksToClose()).toBe(true);

  const back = page.getByRole('link', { name: 'Back to products' });
  await back.click();
  await expect(sheet(page)).toHaveAccessibleName('1 change not saved');
  await sheet(page).getByRole('button', { name: 'Stay' }).click();
  await expect(sheet(page)).toHaveCount(0);

  await page.goBack();
  await expect(sheet(page)).toHaveAccessibleName('1 change not saved');
  await expect(page).toHaveURL(new RegExp(`/admin/products/${product.id}$`));
  await sheet(page).getByRole('button', { name: 'Stay' }).click();

  await page.goBack();
  await sheet(page).getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page).toHaveURL(new RegExp(`q=${product.code}`));
  await saves.release();
  await expect.poll(async () => (await stored(db, product.id)).name).toBe('Slow to save');
});

test('a link followed during a save goes on by itself when the save arrives', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const product = await draft(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  const saves = await holdSaves(page);
  await type(page, 'Name', 'Arrives soon');
  await page.getByRole('link', { name: 'Back to products' }).click();
  await expect(sheet(page)).toBeVisible();
  await saves.release();
  await expect(heading(page, 'Products')).toBeVisible();
});

test('the save address keeps its answers private and refuses another origin', async ({ page, db, baseURL }) => {
  const owner = await addOwnPerson(db, 'owner');
  const product = await draft(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  const [response] = await Promise.all([page.waitForResponse(FIELD), type(page, 'Name', 'With headers')]);
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('private, no-store');

  const save = { person: owner.id, productId: product.id, field: 'name', base: 'With headers', value: 'From elsewhere', token: crypto.randomUUID(), seenVersion: 2 };
  for (const headers of [{ origin: 'https://elsewhere.example' }, {}] as Record<string, string>[]) {
    const refused = await page.request.post('/api/admin/products/field', { data: save, headers });
    expect(refused.status()).toBe(403);
    expect(refused.headers()['cache-control']).toBe('private, no-store');
  }
  const plain = await page.request.post('/api/admin/products/field', { data: 'name=x', headers: { origin: baseURL!, 'content-type': 'text/plain' } });
  expect(plain.status()).toBe(415);
  expect((await stored(db, product.id)).name).toBe('With headers');
});

/** Checked in light and dark, and photographed at both widths when asked. */
async function looks(page: Page, name: string, project: string, what: Locator) {
  await expect(what).toBeVisible();
  const before = page.viewportSize()!;
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await accessible(page);
    if (SHOTS) {
      const width = project === 'phone' ? 390 : 1280;
      await page.setViewportSize({ width, height: project === 'phone' ? 844 : 800 });
      await page.screenshot({ path: `${SHOTS}/${name}-${width}-${scheme}.png` });
      await page.setViewportSize(before);
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('every sheet passes the accessibility checks, and a restored product saves again', async ({ page, db, context }, info) => {
  test.setTimeout(150_000);
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  const product = await draft(db, owner);
  const project = info.project.name;
  await signIn(page, owner);
  await open(page, product.id);
  await looks(page, 'page', project, field(page, 'Name'));

  // A change by a colleague to the same field.
  await db.update(catalogProducts).set({ description: 'A broad silver kada with a plain finish, for daily wear.', version: 2 }).where(eq(catalogProducts.id, product.id));
  await type(page, 'Description', 'A narrow silver kada with a plain finish, for festivals.');
  await looks(page, 'conflict', project, sheet(page));
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await looks(page, 'conflict-closed', project, page.getByRole('button', { name: 'Compare' }));
  await page.getByRole('button', { name: 'Compare' }).click();
  await sheet(page).getByRole('button', { name: 'Use theirs' }).click();

  // Leaving during a save.
  const saves = await holdSaves(page);
  await type(page, 'Name', 'Held');
  await page.getByRole('link', { name: 'Back to products' }).click();
  await looks(page, 'leave', project, sheet(page));
  await sheet(page).getByRole('button', { name: 'Stay' }).click();
  await saves.release();
  await expect(status(page)).toHaveText('All changes saved');

  // Archived by someone else meanwhile.
  await open(page, product.id);
  const { version } = await stored(db, product.id);
  await db.update(catalogProducts).set({ state: 'archived', version: version + 1 }).where(eq(catalogProducts.id, product.id));
  await db.insert(auditLogs).values({ userId: manager.id, action: 'product.archived', entityType: 'product', entityId: product.id, details: { version: version + 1 } });
  await type(page, 'Name', 'Typed while it was archived');
  await expect(sheet(page)).toContainText(`${manager.name} archived this at`);
  await expect(sheet(page)).toContainText('Name: Typed while it was archived');
  await looks(page, 'moved', project, sheet(page));
  await sheet(page).getByRole('button', { name: 'Close' }).last().click();
  await looks(page, 'moved-closed', project, page.getByRole('button', { name: 'See what is kept' }));
  await page.getByRole('button', { name: 'Bring back as a draft' }).click();
  await expect(field(page, 'Name')).toHaveValue('Typed while it was archived');
  await expect(field(page, 'Name')).toBeEnabled();
  await page.getByTestId('state-name').getByRole('button', { name: 'Try again' }).click();
  await expect.poll(async () => (await stored(db, product.id)).name).toBe('Typed while it was archived');

  // The sign-in ended, then someone else.
  await endSignIn(db, owner);
  await type(page, 'Care', 'Wipe it.');
  await looks(page, 'signed-out', project, sheet(page));
  await context.clearCookies();
  const second = await context.newPage();
  await signIn(second, manager);
  await expect(status(page)).toHaveText('Someone else signed in on this device. Reload this page.');
  await looks(page, 'gone', project, page.getByRole('button', { name: 'Reload' }));
});

test('a draft published meanwhile saves again once the sheet is closed, and what was kept waits to be asked', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  const product = await draft(db, owner);
  await signIn(page, owner);
  await open(page, product.id);
  const { version } = await stored(db, product.id);
  await db.update(catalogProducts).set({ state: 'published', version: version + 1 }).where(eq(catalogProducts.id, product.id));
  await db.insert(auditLogs).values({ userId: manager.id, action: 'product.published', entityType: 'product', entityId: product.id, details: { version: version + 1 } });
  await type(page, 'Name', 'Typed as it went live');
  await expect(sheet(page)).toContainText(`${manager.name} published this at`);
  await sheet(page).getByRole('button', { name: 'Close' }).last().click();
  await expect(page.getByRole('button', { name: 'See what is kept' })).toHaveCount(0);
  await expect(status(page)).toHaveText('1 change not saved');
  await type(page, 'Care', 'Wipe with a soft cloth.');
  await expect.poll(async () => (await stored(db, product.id)).careInstructions).toBe('Wipe with a soft cloth.');
  expect((await stored(db, product.id)).name).toBe(product.name);
  await expect(field(page, 'Name')).toHaveValue('Typed as it went live');
  await page.getByTestId('state-name').getByRole('button', { name: 'Try again' }).click();
  await expect.poll(async () => (await stored(db, product.id)).name).toBe('Typed as it went live');
  await expect(status(page)).toHaveText('All changes saved');
  // Out of the lists other tests read.
  await retireSeed(db, product.id);
});
