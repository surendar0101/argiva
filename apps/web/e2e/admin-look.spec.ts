/** Light, Dark and System: the admin's own look, and nothing of it on the shop. */
import type { Page } from '@playwright/test';
import { expect, signIn, test, signOut } from './admin-fixtures';
import { addOwnPerson } from './test-people';

const KEY = 'argiva.admin.mode';
// The admin's dark tokens as the browser reports them: page, field background, ink, primary button.
const DARK = { page: 'rgb(18, 20, 19)', field: 'rgb(18, 20, 19)', fieldBorder: 'rgb(124, 131, 127)', surface: '#1c1f1e', ink: 'rgb(236, 234, 228)' };
const LIGHT_PAGE = 'rgb(241, 241, 238)';

const wrapper = (page: Page) => page.locator('[data-admin-mode]');
const colours = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((element) => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, color: style.color, font: style.fontFamily, scheme: style.colorScheme };
  });
const themeColours = (page: Page) =>
  page.locator('meta[name="theme-color"]').evaluateAll((metas) => metas.map((meta) => meta.getAttribute('content')));
const shopColours = async (page: Page) => ({
  root: await colours(page, 'html'),
  body: await colours(page, 'body'),
  themeColours: await themeColours(page),
  heading: await colours(page, 'h1'),
  header: await colours(page, 'header'),
});
/** Every style rule the page has that mentions the admin's wrapper or fonts. */
const adminRules = (page: Page) =>
  page.evaluate(() =>
    [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText)).filter((text) => /data-admin-mode|Schibsted|Martian/.test(text)).length,
  );

test.describe('on a dark device', () => {
  test.use({ colorScheme: 'dark' });

  test('the first paint is dark, before any of the app has run', async ({ page }) => {
    await page.route('**/_next/static/**/*.js', (route) => route.abort());
    await page.addInitScript(() => {
      // The mode the wrapper has in the first frame with anything in it. Before its script has run there is nothing: the
      // script is its first child, and the browser reads no further until it has run.
      const look = () => {
        const element = document.querySelector('[data-admin-mode] > script ~ *')?.parentElement;
        if (element) (window as unknown as { firstMode: string | null }).firstMode = element.getAttribute('data-admin-mode');
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto('/admin/sign-in');
    await expect(wrapper(page)).toHaveAttribute('data-admin-mode', 'dark');
    await expect.poll(() => page.evaluate(() => (window as unknown as { firstMode?: string }).firstMode)).toBe('dark');
    expect((await colours(page, '[data-admin-mode]')).background).toBe(DARK.page);
  });

  test('a real button and input have the admin colours, and Light survives a reload and signing out', async ({ page, db }) => {
    await page.goto('/admin/sign-in');
    const button = page.getByRole('button', { name: 'Sign in', exact: true });
    await expect(button).toBeEnabled();
    expect(await colours(page, 'input[type="email"]')).toMatchObject({ background: DARK.field, color: DARK.ink });
    await expect(page.locator('input[type="email"]')).toHaveCSS('border-top-color', DARK.fieldBorder);
    const primary = await button.evaluate((element) => ({ background: getComputedStyle(element).backgroundColor, color: getComputedStyle(element).color }));
    expect(primary).toEqual({ background: DARK.ink, color: DARK.page });
    expect((await colours(page, '[data-admin-mode]')).font).toContain('Schibsted Grotesk');

    // ModeControl reaches the screen with the menu; until then the choice is set where it is kept.
    await page.evaluate((key) => localStorage.setItem(key, 'light'), KEY);
    await page.reload();
    await expect(wrapper(page)).toHaveAttribute('data-admin-mode', 'light');
    expect((await colours(page, '[data-admin-mode]')).background).toBe(LIGHT_PAGE);

    const owner = await addOwnPerson(db, 'owner');
    await signIn(page, owner);
    await expect(wrapper(page)).toHaveAttribute('data-admin-mode', 'light');
    await signOut(page);
    await expect(page).toHaveURL(/\/admin\/sign-in$/);
    await expect(wrapper(page)).toHaveAttribute('data-admin-mode', 'light');
  });

  test('with System, a change on the device is followed at once', async ({ page }) => {
    await page.goto('/admin/sign-in');
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
    await expect(wrapper(page)).toHaveAttribute('data-admin-mode', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(wrapper(page)).toHaveAttribute('data-admin-mode', 'light');
  });

  test('a wrong stored value falls back to the device, with no error', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript((key) => localStorage.setItem(key, 'purple'), KEY);
    await page.goto('/admin/sign-in');
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
    await expect(wrapper(page)).toHaveAttribute('data-admin-mode', 'dark');
    expect(errors).toEqual([]);
  });

  test('blocked storage falls back to the device, with no error', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get: () => {
          throw new DOMException('blocked', 'SecurityError');
        },
      });
    });
    await page.goto('/admin/sign-in');
    await expect(wrapper(page)).toHaveAttribute('data-admin-mode', 'dark');
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test('after a dark admin, the shop in the same tab keeps its own colours and loads nothing of the admin', async ({ page, openBrowser }) => {
    const fresh = await openBrowser();
    await fresh.emulateMedia({ colorScheme: 'dark' });
    await fresh.goto(new URL('/', test.info().project.use.baseURL).href);
    const expected = await shopColours(fresh);
    expect(await adminRules(fresh)).toBe(0);

    await page.goto('/admin/sign-in');
    await expect(wrapper(page)).toHaveAttribute('data-admin-mode', 'dark');
    // The page behind the wrapper: what shows past its ends, and the scrollbar.
    expect((await colours(page, 'body')).background).toBe(DARK.page);
    expect((await colours(page, 'html')).scheme).toBe('dark');
    await expect.poll(() => themeColours(page)).toEqual([DARK.surface]);
    await page.goto('/');
    await expect(wrapper(page)).toHaveCount(0);
    expect(await shopColours(page)).toEqual(expected);
    expect(await adminRules(page)).toBe(0);
  });
});

test.describe('with scripts off', () => {
  test.use({ javaScriptEnabled: false, colorScheme: 'dark' });

  test('the sign-in screen has the light admin look', async ({ page }) => {
    await page.goto('/admin/sign-in');
    await expect(wrapper(page)).toHaveAttribute('data-admin-mode', 'light');
    expect((await colours(page, '[data-admin-mode]')).background).toBe(LIGHT_PAGE);
  });
});
