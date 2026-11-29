/** Every admin screen passes the accessibility checks and fits the window; none is advertised. */
import { chargeTemplates, silverCategories } from '@argiva/db';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  alertMessage,
  expect,
  heading,
  openForm,
  SENT_FOR_APPROVAL,
  sendNewCategory,
  signIn,
  signInWithoutCode,
  submitSignIn,
  test,
} from './admin-fixtures';
import { addOwnPerson } from './test-people';

// Entrance animations fade text in, which would be measured as low contrast.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

/** The pages in `src/app/admin`, and how each shows in an address here. */
const SCREENS = [
  '',
  '[...missing]',
  'categories',
  'categories/[id]',
  'categories/new',
  'categories/templates',
  'categories/templates/[id]',
  'categories/templates/new',
  'change-password',
  'code',
  'enrol',
  'help',
  'playground',
  'settings',
  'sign-in',
  'staff',
];

test('the list of screens checked here is every admin page', () => {
  const root = fileURLToPath(new URL('../src/app/admin', import.meta.url));
  const pages = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file === 'page.tsx' || file.endsWith('/page.tsx'))
    .map((file) => file.replace(/\/?page\.tsx$/, ''));
  expect(pages.sort()).toEqual([...SCREENS].sort());
});

/** Checks the screen now shown, once it responds and its colour changes have finished. */
async function check(page: Page, title: string) {
  await expect(heading(page, title)).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('button:disabled:not([aria-disabled])').filter({ hasNotText: 'Publish' })).toHaveCount(0);
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
  });
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(
    violations.map((violation) => ({ rule: violation.id, elements: violation.nodes.map((node) => node.target.join(' ')) })),
    title,
  ).toEqual([]);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sideways, `${title} scrolls sideways`).toBeLessThanOrEqual(0);
}

async function visit(page: Page, path: string, title: string) {
  await page.goto(path);
  await check(page, title);
}

test('the sign-in screens', async ({ page, db, openBrowser }) => {
  // Several sign-ins and many screens checked.
  test.slow();
  await visit(page, '/admin/sign-in', 'Sign in');
  await visit(page, '/admin/sign-in?problem=google', 'Sign in');
  await submitSignIn(page, 'nobody@e2e.argiva.test', 'e2e-only-no-such-password');
  await expect(alertMessage(page)).toBeVisible();
  await check(page, 'Sign in');

  const newcomer = await addOwnPerson(db, 'manager', { authenticator: false, temporary: true });
  const theirs = await openBrowser();
  await submitSignIn(theirs, newcomer.email, newcomer.password);
  await expect(theirs).toHaveURL(/change-password$/);
  await check(theirs, 'Choose a new password');

  const starting = await addOwnPerson(db, 'owner', { authenticator: false });
  const setUp = await openBrowser();
  await submitSignIn(setUp, starting.email, starting.password);
  await expect(setUp).toHaveURL(/enrol$/);
  await check(setUp, 'Set up your authenticator');
  await setUp.getByLabel('Your password').fill(starting.password);
  await setUp.getByRole('button', { name: 'Continue' }).click();
  await expect(setUp.getByRole('img', { name: /QR code/ })).toBeVisible();
  await check(setUp, 'Set up your authenticator');

  const returning = await addOwnPerson(db, 'owner');
  const code = await openBrowser();
  await signInWithoutCode(code, returning);
  await check(code, 'Enter your code');
});

test("the Owner's screens", async ({ page, db, openBrowser }) => {
  // Several sign-ins and many screens checked.
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  const tag = owner.id.slice(0, 8);
  const lines = [{ id: 'm', name: 'Making charge', basis: 'per_gram' as const, value: 2000, customerVisible: true }];
  const [category] = await db
    .insert(silverCategories)
    .values({ name: `Shown ${tag}`, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines })
    .returning();
  const [template] = await db.insert(chargeTemplates).values({ name: `Shown charges ${tag}`, lines }).returning();

  // Something waiting, so Home shows a request.
  const asking = await openBrowser();
  await signIn(asking, manager);
  await sendNewCategory(asking, `Waiting ${tag}`);
  await expect(asking.getByRole('status').filter({ hasText: SENT_FOR_APPROVAL })).toBeVisible();
  await check(asking, 'Add a category');

  await signIn(page, owner);
  await check(page, 'Home');
  await visit(page, '/admin/categories', 'Categories');
  await visit(page, `/admin/categories/${category!.id}`, category!.name);
  await visit(page, '/admin/categories/new', 'Add a category');
  await visit(page, '/admin/categories/templates', 'Charge templates');
  await visit(page, `/admin/categories/templates/${template!.id}`, template!.name);
  await visit(page, '/admin/categories/templates/new', 'Add a template');
  await visit(page, '/admin/settings', 'Settings');
  await visit(page, '/admin/playground', 'Playground (practice)');
  await visit(page, '/admin/help', 'Help');
  await openForm(page, '/admin/staff', 'Add person');
  await check(page, 'Staff');
  await visit(page, '/admin/no-such-page', 'Page not found');
});

test('what other roles see: a waiting request, read-only pages and a refusal', async ({ page, db }) => {
  const editor = await addOwnPerson(db, 'catalog_editor');
  const [category] = await db
    .insert(silverCategories)
    .values({ name: `Read only ${editor.id.slice(0, 8)}`, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines: [] })
    .returning();
  await signIn(page, editor);
  await check(page, 'Home');
  await visit(page, `/admin/categories/${category!.id}`, category!.name);
  await visit(page, '/admin/staff', 'You cannot open this page');
});

test('admin pages are not in the sitemap, and search engines are told to stay out', async ({ page, request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  // The sitemap does list pages.
  expect(sitemap).toContain('/collections');
  expect(sitemap).not.toContain('/admin');
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /admin');
  await page.goto('/admin/sign-in');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});
