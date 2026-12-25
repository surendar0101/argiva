/**
 * What the admin browser tests share. They stay independent of each other and of timing:
 * - every browser has its own client address, so the sign-in library's per-address limit
 *   (3 sign-ins in 10 seconds) is never shared between tests;
 * - tests that change anything about a person use their own, so the per-person limits and locks
 *   are never shared either.
 */
import AxeBuilder from '@axe-core/playwright';
import { rateLimits } from '@argiva/db';
import { expect, test as base, type Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { codeFor, openTestDatabase, type TestDatabase, type TestPerson } from './test-people';

/** A made-up client address from the documentation range; each differs in its first 64 bits. */
const ownAddress = () => `2001:db8:${randomInt(0x10000).toString(16)}:${randomInt(0x10000).toString(16)}::1`;

export const test = base.extend<{ openBrowser: () => Promise<Page> }, { db: TestDatabase }>({
  // Playwright reads a fixture's needs from this pattern, so it has to be there even when empty.
  // eslint-disable-next-line no-empty-pattern
  extraHTTPHeaders: async ({}, provide) => provide({ 'x-forwarded-for': ownAddress() }),
  db: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, provide) => {
      const { db, close } = openTestDatabase();
      await provide(db);
      await close();
    },
    { scope: 'worker' },
  ],
  /** A further person's browser: its own cookies and address, the same device settings. */
  openBrowser: async ({ browser }, provide) => {
    const opened: Page[] = [];
    await provide(async () => {
      const context = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': ownAddress() } });
      const page = await context.newPage();
      opened.push(page);
      return page;
    });
    for (const page of opened) await page.context().close();
  },
});

export { expect };

export const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });

/** The message on screen. Next.js keeps an empty alert of its own outside the main area. */
export const alertMessage = (page: Page) => page.getByRole('main').getByRole('alert');

/** Fills the sign-in screen and sends it. Does not say whether it worked. */
export async function submitSignIn(page: Page, email: string, password: string) {
  await page.goto('/admin/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

export async function enterCode(page: Page, code: string) {
  await page.getByLabel('6-digit code').fill(code);
  await page.getByRole('button', { name: 'Continue' }).click();
}

/** Password only: leaves a person who has an authenticator waiting at the code step. */
export async function signInWithoutCode(page: Page, person: TestPerson) {
  await submitSignIn(page, person.email, person.password);
  await expect(page).toHaveURL(/\/admin\/code$/);
}

/** Password, then the authenticator code, to the admin's Today. */
export async function signIn(page: Page, person: TestPerson) {
  if (!person.secret) throw new Error('This helper signs in people who have an authenticator.');
  await signInWithoutCode(page, person);
  await enterCode(page, await codeFor(person.secret));
  await expect(heading(page, 'Today')).toBeVisible();
}

/** For the seeded people, whom two projects sign in at once: their code count starts again. */
export async function forgetCodeTries(db: TestDatabase, userId: string) {
  await db.delete(rateLimits).where(eq(rateLimits.key, `admin-action:code:${userId}`));
}

/** Opens a pricing form and waits until it responds, so no choice is made before it can be heard. */
export async function openForm(page: Page, path: string, submitLabel: string) {
  await page.goto(path);
  await expect(page.getByRole('button', { name: submitLabel, exact: true })).toBeEnabled();
}

/** Adds a silver category with no charges on its screen; the answer is left on screen. */
export async function sendNewCategory(page: Page, name: string, rate = '100') {
  await openForm(page, '/admin/categories/new', 'Save category');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Silver rate per gram (rupees)').fill(rate);
  await page.getByLabel('Purity', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Finish', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Save category' }).click();
}

/** A link in the admin menu. On a phone most are under "More", which this opens first if it is there and closed. */
export async function menuLink(page: Page, name: string) {
  const more = page.getByRole('navigation', { name: 'Admin menu' }).getByRole('button', { name: /^More/ });
  if ((await more.isVisible()) && (await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  return page.getByRole('navigation', { name: 'Admin menu' }).getByRole('link', { name, exact: true });
}

/** "Sign out" is in "You": behind the initials on a phone, at the foot of the menu on a computer. */
export async function signOut(page: Page) {
  await page.getByRole('button', { name: /^You, / }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
}

/**
 * The accessibility violations on the screen now shown. The phone's bottom bar stays over whatever
 * is scrolled under it, so a control half beneath it reads as too small a target: it, and the
 * product page's Ready bar above it, are set after the page, where they end up anyway, while the
 * screen is measured.
 */
export async function violationsOn(page: Page) {
  const unpinned = await page.addStyleTag({ content: '[data-frame="bar"], #section-publish { position: static !important; }' });
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  await unpinned.evaluate((style) => (style as Element).remove());
  return violations;
}

/** Scrolled to the end of a page on a phone, the last of it is above the bottom bar, not behind it. */
export async function expectEndClearOfBar(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const last = await page.getByRole('main').locator('> *').last().boundingBox();
  const bar = await page.locator('[data-frame="bar"]').boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(bar!.y);
}

export const SENT_FOR_APPROVAL = /^Sent for approval\./;

/** The screen now shown passes the accessibility checks and does not scroll sideways. */
export async function accessible(page: Page) {
  await page.waitForLoadState('networkidle');
  // Just after a save redraws the page, its title can be missing for a moment. One that never comes back fails here.
  await expect(page).toHaveTitle(/\S/);
  const violations = await violationsOn(page);
  expect(violations.map((violation) => ({ rule: violation.id, elements: violation.nodes.map((node) => node.target.join(' ')) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}
