/** The frame around signed-in screens: one menu that stays, a skeleton at once, and every page still guarded. */
import { auditLogs, catalogProducts, sessions, users } from '@argiva/db';
import type { Locator, Page, Request, Route } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { expect, heading, menuLink, signIn, test } from './admin-fixtures';
import { addOwnPerson, type TestDatabase } from './test-people';
import { shopCategory } from './product-seed';

const menu = (page: Page) => page.getByRole('navigation', { name: 'Admin menu' });

const isPrefetch = (request: Request) => Boolean(request.headers()['next-router-prefetch']);
/** A request for the next screen itself, after a tap. */
const isMove = (request: Request) => Boolean(request.headers()['rsc']) && !isPrefetch(request);

/**
 * Waits for the answer to what `path`'s menu entry fetches in advance. Call it before the screen that
 * shows the entry is opened. (A move inside the app is not a page load, so "networkidle" says nothing
 * about it.)
 */
function fetchedAhead(page: Page, path: string) {
  const answer = page.waitForResponse((response) => isPrefetch(response.request()) && new URL(response.url()).pathname === path);
  return async () => {
    await (await answer).finished();
    await page.waitForLoadState('networkidle');
  };
}

/** The frame's one spoken "Loading", outside the page. */
const announcer = (page: Page) => page.locator('[data-frame="status"]');
/** The mark a tapped link shows while its screen has not come. */
const pending = (scope: Locator) => scope.locator('[data-pending]');
/** The thin bar at the top, for a link that is no longer on screen. */
const progress = (page: Page) => page.locator('[data-frame="progress"][data-on]');

/** Keeps the matching requests waiting until `release`. */
async function hold(page: Page, matches: (request: Request) => boolean) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const held: Route[] = [];
  await page.route('**/admin**', async (route) => {
    if (!matches(route.request())) return route.fallback();
    held.push(route);
    await gate;
    await route.fallback();
  });
  return { held, release };
}

async function addDraft(db: TestDatabase, tag: string) {
  const category = await shopCategory(db);
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name: `Framed ring ${tag}`,
      code: `FR-${tag}`.toUpperCase(),
      categoryId: category.id,
      tracking: 'count',
      method: 'piece_rate',
      purity: '92.5',
      finish: 'plain',
    })
    .returning();
  return product!;
}

/**
 * Taps a link and measures, in the page, how long until the skeleton is there and Products is
 * marked as the current entry of the menu that shows.
 */
async function tapAndTime(page: Page, link: ReturnType<Page['getByRole']>) {
  await page.evaluate(() => {
    const timing = window as unknown as { tapMs?: number };
    delete timing.tapMs;
    let from = 0;
    const done = () => {
      const marked = [...document.querySelectorAll('nav[aria-label="Admin menu"] a[href="/admin/products"]')].some(
        (entry) => entry.getAttribute('aria-current') === 'page' && entry.checkVisibility(),
      );
      const loading = [...document.querySelectorAll('main p')].some(
        (status) => status.textContent === 'Loading' && status.parentElement!.checkVisibility(),
      );
      if (from && marked && loading && timing.tapMs === undefined) timing.tapMs = performance.now() - from;
    };
    new MutationObserver(done).observe(document.body, { subtree: true, childList: true, attributes: true });
    document.addEventListener('click', () => ((from = performance.now()), queueMicrotask(done)), { capture: true, once: true });
  });
  await link.click();
  const read = () => page.evaluate(() => (window as unknown as { tapMs?: number }).tapMs);
  await expect.poll(read).toBeDefined();
  return (await read())!;
}

test('signed out, a deep link is a real redirect with no menu or skeleton in the answer', async ({ request }) => {
  for (const path of ['/admin/products', '/admin/products/some-id/price', '/admin/categories/templates', '/admin/no-such-page', '/admin']) {
    const answer = await request.get(path, { maxRedirects: 0 });
    expect(answer.status(), path).toBe(307);
    expect(answer.headers()['location'], path).toBe('/admin/sign-in');
    const body = await answer.text();
    for (const part of ['Admin menu', 'data-frame', '>Loading<', 'Skip to the page']) expect(body, path).not.toContain(part);
  }
});

test('a tap shows the skeleton and marks Products at once, and the menu stays', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const product = await addDraft(db, owner.id.slice(0, 8));
  // What the menu links to has been fetched in advance.
  const products = fetchedAhead(page, '/admin/products');
  await signIn(page, owner);
  await products();
  await menu(page).evaluate((element) => element.setAttribute('data-kept', 'yes'));

  const first = await hold(page, isMove);
  const link = menu(page).getByRole('link', { name: 'Products', exact: true });
  expect(await tapAndTime(page, link)).toBeLessThan(1000);
  await expect(link).toHaveAttribute('aria-current', 'page');
  await expect(announcer(page)).toHaveText('Loading');
  await expect(heading(page, 'Products')).toHaveCount(0);
  await expect(menu(page)).toHaveAttribute('data-kept', 'yes');
  expect(first.held.length).toBeGreaterThan(0);
  first.release();
  await expect(heading(page, 'Products')).toBeVisible();
  await expect(announcer(page)).toHaveText('');
  await expect(menu(page)).toHaveAttribute('data-kept', 'yes');
  await page.unrouteAll({ behavior: 'wait' });

  // From a product to the one step page it still has.
  const price = fetchedAhead(page, `/admin/products/${product.id}/price`);
  await page.goto(`/admin/products/${product.id}`, { waitUntil: 'networkidle' });
  await expect(heading(page, product.name)).toBeVisible();
  await page.locator('summary').filter({ hasText: 'More details' }).click();
  // It is the last thing there, and a link is fetched in advance once it is on screen.
  await page.getByRole('link', { name: 'Offers and charges' }).scrollIntoViewIfNeeded();
  await price();
  await menu(page).evaluate((element) => element.setAttribute('data-kept', 'yes'));
  const second = await hold(page, isMove);
  const step = page.getByRole('link', { name: 'Offers and charges' });
  expect(await tapAndTime(page, step)).toBeLessThan(1000);
  await expect(announcer(page)).toHaveText('Loading');
  await expect(heading(page, product.name)).toHaveCount(0);
  await expect(menu(page)).toHaveAttribute('data-kept', 'yes');
  second.release();
  await expect(page).toHaveURL(/\/price$/);
  await expect(heading(page, product.name)).toBeVisible();
  await expect(menu(page)).toHaveAttribute('data-kept', 'yes');
});

test('an Editor opening People sees the refusal inside the frame', async ({ page, db }) => {
  const editor = await addOwnPerson(db, 'catalog_editor');
  await signIn(page, editor);
  await page.goto('/admin/staff');
  await expect(heading(page, 'You cannot open this page')).toBeVisible();
  await expect(menu(page)).toBeVisible();
  await expect(page.getByRole('main')).toHaveCount(1);
});

test('an Owner made an Editor while a page is open is refused at once, and the menu is right after a reload', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  await page.waitForLoadState('networkidle');
  await db.update(users).set({ role: 'catalog_editor' }).where(eq(users.id, owner.id));
  await (await menuLink(page, 'People')).click();
  await expect(page).toHaveURL(/\/admin\/staff$/);
  await expect(heading(page, 'You cannot open this page')).toBeVisible();
  await expect(page.getByRole('main').locator('form')).toHaveCount(0);
  await page.reload();
  await expect(heading(page, 'You cannot open this page')).toBeVisible();
  await menuLink(page, 'Help');
  await expect(menu(page).getByRole('link', { name: 'People', exact: true })).toHaveCount(0);
});

test('a person switched off while a page is open goes to sign-in at the next tap', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  await page.waitForLoadState('networkidle');
  await db.update(users).set({ active: false }).where(eq(users.id, owner.id));
  await menu(page).getByRole('link', { name: 'Products', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await expect(heading(page, 'Sign in')).toBeVisible();
  await expect(menu(page)).toHaveCount(0);
});

test('a missing product and a page that fails both keep the menu, with one main', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  // On a phone Settings is inside the closed More sheet, so nothing of it is fetched in advance.
  const settings = (page.viewportSize()?.width ?? 0) >= 768 ? fetchedAhead(page, '/admin/settings') : null;
  await page.goto('/admin/products/00000000-0000-0000-0000-000000000000');
  await expect(heading(page, 'Page not found')).toBeVisible();
  await expect(menu(page)).toBeVisible();
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.locator('main')).toHaveCount(1);

  // Settings writes amounts in rupees as it draws itself: break that in this browser only.
  if (settings) await settings();
  else await page.waitForLoadState('networkidle');
  await menu(page).evaluate((element) => element.setAttribute('data-kept', 'yes'));
  await page.evaluate(() => {
    const broken = () => {
      throw new Error('broken for this test');
    };
    Object.defineProperty(Intl.NumberFormat.prototype, 'format', { configurable: true, get: broken });
    Number.prototype.toLocaleString = broken;
    BigInt.prototype.toLocaleString = broken;
  });
  await (await menuLink(page, 'Settings')).click();
  await expect(heading(page, 'Something went wrong')).toBeVisible();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Try again');
  await expect(menu(page)).toHaveAttribute('data-kept', 'yes');
  await expect(page.locator('main')).toHaveCount(1);
});

test('screens fetched in advance do not move the idle deadline', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  const ahead = await hold(page, isPrefetch);
  const answers: number[] = [];
  page.on('response', (response) => {
    if (isPrefetch(response.request())) answers.push(response.status());
  });
  await page.goto('/admin/help');
  await expect(heading(page, 'Help')).toBeVisible();
  await expect.poll(() => ahead.held.length).toBeGreaterThan(0);
  // Old enough that any read of the session would move it.
  const deadline = new Date(Math.floor(Date.now() / 1000) * 1000 + 10 * 60 * 1000);
  await db.update(sessions).set({ expiresAt: deadline }).where(eq(sessions.userId, owner.id));
  const waiting = ahead.held.length;
  ahead.release();
  await expect.poll(() => answers.length).toBeGreaterThanOrEqual(waiting);
  await page.waitForLoadState('networkidle');
  expect(answers.every((status) => status === 200)).toBe(true);
  const read = async () =>
    (await db.select({ expiresAt: sessions.expiresAt }).from(sessions).where(eq(sessions.userId, owner.id)))[0]!.expiresAt;
  expect(await read()).toEqual(deadline);
  // A screen that is opened does move it, so the check above would have seen a read.
  await page.reload();
  await expect.poll(async () => (await read()).getTime()).toBeGreaterThan(deadline.getTime());
});

test('in Practice nothing is sent once the page has loaded', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  await page.waitForLoadState('networkidle');
  const sent: string[] = [];
  const ahead: string[] = [];
  page.on('request', (request) => {
    if (isPrefetch(request)) ahead.push(request.url());
  });
  await page.goto('/admin/playground', { waitUntil: 'networkidle' });
  await expect(heading(page, 'Practice')).toBeVisible();
  page.on('request', (request) => sent.push(`${request.method()} ${request.url()}`));
  await menuLink(page, 'Help');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1000);
  expect(ahead).toEqual([]);
  expect(sent).toEqual([]);
});

test('after five idle minutes a tap is marked at once, and the mark never sticks', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await page.clock.install();
  const ahead = fetchedAhead(page, '/admin/products');
  await signIn(page, owner);
  await ahead();
  await (await menuLink(page, 'Help')).click();
  await expect(heading(page, 'Help')).toBeVisible();
  await page.waitForLoadState('networkidle');
  // What was fetched in advance is too old to use now, so nothing shows until the server answers.
  const held = await hold(page, (request) => Boolean(request.headers()['rsc']));
  await page.clock.fastForward('06:00');
  const products = menu(page).getByRole('link', { name: 'Products', exact: true });
  const prices = menu(page).getByRole('link', { name: 'Prices', exact: true });
  const height = (await products.boundingBox())!.height;

  await products.click();
  await expect(pending(products)).toBeVisible();
  await expect(progress(page)).toBeVisible();
  await expect(announcer(page)).toHaveText('Loading');
  await expect(heading(page, 'Help')).toBeVisible();
  expect((await products.boundingBox())!.height).toBe(height);

  // Another tap takes the mark with it.
  await prices.click();
  await expect(pending(prices)).toBeVisible();
  await expect(pending(products)).toHaveCount(0);

  // Back gives the tap up.
  await page.goBack();
  await expect(heading(page, 'Today')).toBeVisible();
  await expect(pending(menu(page))).toHaveCount(0);
  await expect(progress(page)).toHaveCount(0);

  // A link that closes More as it is tapped leaves the bar.
  await (await menuLink(page, 'People')).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(progress(page)).toBeVisible();

  // Add.
  const add = page.locator('[data-frame="bar"] a[href="/admin/products/new"]:visible, [data-frame="top"] a[href="/admin/products/new"]:visible');
  await add.click();
  await expect(pending(add)).toBeVisible();

  held.release();
  await expect(page).toHaveURL(/\/admin\/products\/new$/);
  await expect(page.locator('[data-pending]')).toHaveCount(0);
  await expect(progress(page)).toHaveCount(0);
  await expect(announcer(page)).toHaveText('');
});

test('a tap on the screen already open leaves no mark behind', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await page.clock.install();
  await signIn(page, owner);
  await menu(page).getByRole('link', { name: 'Products', exact: true }).click();
  await expect(heading(page, 'Products')).toBeVisible();
  await page.clock.fastForward('06:00');
  await menu(page).getByRole('link', { name: 'Products', exact: true }).click();
  await page.waitForLoadState('networkidle');
  await expect(heading(page, 'Products')).toBeVisible();
  await expect(page.locator('[data-pending]')).toHaveCount(0);
  await expect(progress(page)).toHaveCount(0);
});

test('after five idle minutes a product step is marked at once', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const product = await addDraft(db, owner.id.slice(0, 8));
  await page.clock.install();
  await signIn(page, owner);
  const ahead = fetchedAhead(page, `/admin/products/${product.id}/price`);
  await page.goto(`/admin/products/${product.id}`, { waitUntil: 'networkidle' });
  await page.locator('summary').filter({ hasText: 'More details' }).click();
  // It is the last thing there, and a link is fetched in advance once it is on screen.
  await page.getByRole('link', { name: 'Offers and charges' }).scrollIntoViewIfNeeded();
  await ahead();
  // Held before the clock moves: a link renews what it fetched ahead as soon as that is too old, and
  // with a new copy the tap goes straight to the skeleton, with no mark.
  const held = await hold(page, (request) => Boolean(request.headers()['rsc']));
  await page.clock.fastForward('06:00');
  const step = page.getByRole('link', { name: 'Offers and charges' });
  await step.click();
  await expect(pending(step)).toBeVisible();
  await expect(progress(page)).toBeVisible();
  held.release();
  await expect(page).toHaveURL(/\/price$/);
  await expect(page.locator('[data-pending]')).toHaveCount(0);
  await expect(progress(page)).toHaveCount(0);
});

/** Taps the link with the reply held: the mark and "Loading" show, nothing moves, and both go. */
async function markedUntilItComes(page: Page, link: Locator, idle?: string) {
  const held = await hold(page, (request) => Boolean(request.headers()['rsc']));
  if (idle) await page.clock.fastForward(idle);
  // Where it is in the page, not in the window: the tap may scroll to reach it.
  const place = () => link.evaluate((a: HTMLElement) => ({ x: a.offsetLeft, y: a.offsetTop, width: a.offsetWidth, height: a.offsetHeight }));
  const before = await place();
  await link.click();
  await expect(pending(link)).toBeVisible();
  await expect(announcer(page)).toHaveText('Loading');
  expect(await place()).toEqual(before);
  held.release();
  await expect(page.locator('[data-pending]')).toHaveCount(0);
  await expect(announcer(page)).toHaveText('');
  await page.unroute('**/admin**');
}

test('a link that changes only the query is marked at once', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  // More than one page of this person's history, dated long ago so it stays behind everyone else's.
  await db.insert(auditLogs).values(
    Array.from({ length: 51 }, () => ({ userId: owner.id, action: 'settings.saved', entityType: 'settings', entityId: 'shop', createdAt: new Date('2020-01-01T00:00:00Z') })),
  );
  await signIn(page, owner);
  for (const [path, name] of [
    ['/admin/products', /^Drafts/],
    ['/admin/prices', 'Change many'],
    [`/admin/history?person=${owner.id}`, 'Older entries'],
  ] as const) {
    await page.goto(path, { waitUntil: 'networkidle' });
    await markedUntilItComes(page, page.getByRole('main').getByRole('link', { name, exact: true }));
  }
});

test('after five idle minutes a product card and a back link are marked at once', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const tag = owner.id.slice(0, 8);
  const product = await addDraft(db, tag);
  await page.clock.install();
  await signIn(page, owner);
  for (const [path, name] of [
    [`/admin/products?q=${tag}`, product.name],
    [`/admin/products/${product.id}`, 'Back to products'],
  ] as const) {
    await page.goto(path, { waitUntil: 'networkidle' });
    await markedUntilItComes(page, page.getByRole('main').getByRole('link', { name, exact: true }), '06:00');
  }
});

test('an unknown admin address is a real 404 that never shows the Today skeleton', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  const answer = (await page.goto('/admin/no-such-page'))!;
  expect(answer.status()).toBe(404);
  expect(await answer.text()).not.toContain('>Loading<');
  await expect(heading(page, 'Page not found')).toBeVisible();
  await expect(menu(page)).toBeVisible();
});

test('in Practice reached by a tap nothing more is sent', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  await page.waitForLoadState('networkidle');
  await (await menuLink(page, 'Practice')).click();
  await expect(heading(page, 'Practice')).toBeVisible();
  // Let the move and whatever was already on its way finish.
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  const sent: string[] = [];
  page.on('request', (request) => sent.push(`${request.method()} ${request.url()}`));
  await menuLink(page, 'Help');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1000);
  expect(sent).toEqual([]);
});
