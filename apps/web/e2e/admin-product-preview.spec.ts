/**
 * The preview's frame: the shop page a person is shown before customers can see it. It must work
 * like the shop's page, send nobody anywhere, and look the same whatever the admin's mode.
 */
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { accessible, expect, forgetCodeTries, signIn, test } from './admin-fixtures';
import { watchForFaults } from './page-health';
import { addSeedSizes, seedProduct } from './product-seed';
import { addOwnPerson, type TestDatabase } from './test-people';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

const SHOTS = process.env.PREVIEW_SHOTS;

async function preview(page: Page, db: TestDatabase) {
  const owner = await addOwnPerson(db, 'owner');
  const seeded = await seedProduct(db, { tracking: 'count', method: 'piece_rate', tag: owner.id.slice(0, 8), createdBy: owner.id, photos: 2 });
  await addSeedSizes(db, seeded, ['12', '14']);
  await signIn(page, owner);
  const band = `/admin/preview/products/${seeded.product.id}`;
  return { seeded, owner, band, frameAddress: `${band}/frame` };
}

const inFrame = (page: Page) => page.frameLocator('iframe[title="The shop page in this preview"]');
const theFrame = (page: Page, address: string) => page.frames().find((frame) => frame.url().endsWith(address))!;

/** Taps where the thing is, whatever would receive it. */
async function tap(page: Page, address: string, selector: string) {
  const target = inFrame(page).locator(selector).first();
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  expect(theFrame(page, address)).toBeTruthy();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** A link like the shop's Ask on WhatsApp, which is only there when a number is set. */
const addWhatsappLink = (page: Page, address: string) =>
  theFrame(page, address).evaluate(() => {
    const link = document.createElement('a');
    link.id = 'ask';
    link.href = 'https://wa.me/910000000000';
    link.target = '_blank';
    link.textContent = 'Ask on WhatsApp';
    document.querySelector('main')!.prepend(link);
  });

test('the shop page works in its frame, shows its photos, and no link opens anything', async ({ page, db }) => {
  test.slow();
  const { band, frameAddress } = await preview(page, db);
  // Leave the page sign-in ended on first: the files it was still fetching ahead are cancelled, which is no fault.
  await page.goto('about:blank');
  const faults = watchForFaults(page);
  const opened: string[] = [];
  page.context().on('page', (other) => opened.push(other.url()));
  await page.goto(band, { waitUntil: 'networkidle' });
  const frame = inFrame(page);
  await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(frame.locator('[inert]')).toHaveCount(0);

  // The photos come from the signed-in address, inside the sandbox too.
  const photo = frame.locator('main img[src*="/admin/photo-files/"]').filter({ visible: true }).first();
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);

  // The page's own controls work.
  await frame.getByRole('radio', { name: /14/ }).check();
  await expect(frame.getByRole('radio', { name: /14/ })).toBeChecked();
  const fold = frame.locator('main details').first();
  const wasOpen = await fold.evaluate((one: HTMLDetailsElement) => one.open);
  await fold.locator('summary').click();
  await expect.poll(() => fold.evaluate((one: HTMLDetailsElement) => one.open)).toBe(!wasOpen);

  await addWhatsappLink(page, frameAddress);
  for (const link of ['#ask', 'nav[aria-label="Breadcrumb"] a', 'footer a[target="_blank"]', 'header a']) {
    if (link.startsWith('footer') && (await frame.locator(link).count()) === 0) continue;
    await tap(page, frameAddress, link);
    // Said on the band, not as a shop message.
    await expect(page.getByRole('status')).toHaveText('Links are off in a preview.');
  }
  await page.waitForTimeout(500);
  expect(opened).toEqual([]);
  expect(theFrame(page, frameAddress)).toBeTruthy();
  expect(page.url()).toContain(band);
  expect(faults).toEqual([]);
});

test('before its script has loaded, a tap on a link or WhatsApp opens nothing', async ({ page, db }) => {
  test.slow();
  const { band, frameAddress } = await preview(page, db);
  const opened: string[] = [];
  page.context().on('page', (other) => opened.push(other.url()));
  await page.route('**/_next/static/**/*.js', (route) => route.abort());
  await page.goto(band, { waitUntil: 'load' });
  await expect(inFrame(page).getByRole('heading', { level: 1 })).toBeVisible();
  await addWhatsappLink(page, frameAddress);
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest()) asked.push(request.url());
  });
  for (const link of ['nav[aria-label="Breadcrumb"] a', 'header a', '#ask']) {
    await tap(page, frameAddress, link);
  }
  await page.waitForTimeout(1000);
  expect(opened).toEqual([]);
  expect(asked.filter((url) => !url.includes('wa.me'))).toEqual([]);

  // Without `inert` the sandbox alone still holds a link that wants a window of its own, and an
  // ordinary link does load, so the taps above were real ones.
  await theFrame(page, frameAddress).evaluate(() => document.querySelector('[inert]')!.removeAttribute('inert'));
  await tap(page, frameAddress, '#ask');
  await page.waitForTimeout(1000);
  expect(opened).toEqual([]);
  await tap(page, frameAddress, 'nav[aria-label="Breadcrumb"] a');
  await expect.poll(() => asked.length).toBeGreaterThan(0);
});

test('the frame opened as a page of its own goes to the band page, even in a browser that does not say', async ({ page, db }) => {
  const { band, frameAddress } = await preview(page, db);
  let unsaid = 0;
  await page.route(`**${frameAddress}`, async (route) => {
    unsaid += 1;
    const headers = { ...(await route.request().allHeaders()), 'sec-fetch-dest': 'empty' };
    await route.fulfill({ response: await route.fetch({ headers }) });
  });
  await page.goto(frameAddress);
  await expect(page).toHaveURL(new RegExp(`${band}$`));
  await expect(page.locator('iframe')).toBeVisible();
  expect(unsaid).toBeGreaterThan(0);
  // The frame on the band page may still be on its way through the route.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('the shop page in the frame looks in the admin’s dark mode as it does in light', async ({ page, db }, info) => {
  test.slow();
  const { band } = await preview(page, db);
  const shot = async (mode: 'light' | 'dark') => {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: 'reduce' });
    await page.evaluate((value) => localStorage.setItem('argiva.admin.mode', value), mode);
    await page.goto(band, { waitUntil: 'networkidle' });
    await expect(page.locator(`[data-admin-mode="${mode}"]`)).toHaveCount(1);
    const frame = inFrame(page);
    await expect(frame.locator('[inert]')).toHaveCount(0);
    await frame.getByRole('radio', { name: /14/ }).check();
    await expect(frame.locator('[data-admin-mode]')).toHaveCount(0);
    expect(await frame.locator('body').evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('normal');
    await frame.locator('main img').filter({ visible: true }).first().evaluate((image: HTMLImageElement) => image.decode());
    // Other specs publish products while this one runs, so the neighbours are left out of the picture.
    await frame.locator('body').evaluate((body) => {
      for (const heading of body.querySelectorAll('main h2')) {
        if (heading.textContent === 'Goes well with this') heading.closest('section')!.style.display = 'none';
      }
    });
    await page.mouse.move(0, 0);
    // The whole of the frame, so that the size picker is in the picture, without the band page's own border, at the top so that none of the band page shows at an edge.
    await page.locator('iframe').evaluate((element: HTMLIFrameElement) => {
      // Its holder is no longer what it is placed against, so that it starts on a whole pixel at the top.
      element.parentElement!.style.position = 'static';
      Object.assign(element.style, { height: '1900px', border: '0', position: 'absolute', top: '0', left: '0', zIndex: '99' });
    });
    await page.waitForTimeout(500);
    return page.locator('iframe').screenshot({ animations: 'disabled', ...(SHOTS ? { path: `${SHOTS}/preview-${info.project.name}-${mode}.png` } : {}) });
  };
  const pixels = async (mode: 'light' | 'dark') => sharp(await shot(mode)).raw().toBuffer();
  const light = await pixels('light');
  const dark = await pixels('dark');
  expect(dark.length).toBe(light.length);
  // The same page drawn twice can smooth a curved edge one shade differently. A dark colour getting in is far more.
  expect(light.reduce((most, value, at) => Math.max(most, Math.abs(value - dark[at]!)), 0)).toBeLessThanOrEqual(3);
});

test('Preview on the product page opens a draft in one tap, changes view, and closing comes back to the button', async ({ page, db }, info) => {
  test.slow();
  const { seeded, band } = await preview(page, db);
  await page.goto(`/admin/products/${seeded.product.id}`, { waitUntil: 'networkidle' });
  // The header's on a computer, and the Ready bar's, which is the only one a phone shows.
  const button = page.getByRole('button', { name: 'Preview', exact: true }).filter({ visible: true }).first();
  const name = page.getByLabel('Name', { exact: true }).and(page.locator('input, textarea'));
  await expect(name).toBeEnabled();
  // Typed and tapped at once: the preview waits for the save and shows the saved words.
  await name.fill('Renamed just now');
  const [tab] = await Promise.all([page.waitForEvent('popup'), button.click()]);
  await expect(tab).toHaveURL(new RegExp(`${band}$`));
  const faults = watchForFaults(tab);
  await expect(inFrame(tab).getByRole('heading', { level: 1 })).toHaveText('Renamed just now');
  await expect(tab.getByText('Preview. Customers cannot see this yet.', { exact: false })).toBeVisible();

  // The choice of size is the computer's alone.
  if (info.project.name === 'desktop') {
    await expect(tab.getByRole('button', { name: 'Computer' })).toHaveAttribute('aria-pressed', 'true');
    await tab.getByRole('button', { name: 'Phone' }).click();
    expect((await tab.locator('iframe').boundingBox())!.width).toBe(390);
  }
  // By keyboard.
  await tab.getByRole('button', { name: 'In a list' }).press('Enter');
  await expect(inFrame(tab).getByRole('heading', { level: 2, name: 'Renamed just now' })).toBeVisible();
  await inFrame(tab).getByRole('listitem').filter({ hasText: 'Renamed just now' }).getByRole('link').first().click();
  await expect(tab.getByRole('status')).toHaveText('Links are off in a preview.');
  await accessible(tab);
  // Changing the view loads the frame afresh, which drops pictures still on their way.
  expect(faults.filter((fault) => !/\/photo(s|-files)\/.*ERR_ABORTED/.test(fault))).toEqual([]);

  // Again: the same tab.
  await button.click();
  await expect(tab).toHaveURL(new RegExp(`${band}$`));
  expect(page.context().pages()).toHaveLength(2);

  const closed = tab.waitForEvent('close');
  // The key closes the page it was pressed on, so the press itself may report that.
  await tab.getByRole('button', { name: 'Close preview' }).press('Enter').catch(() => {});
  await closed;
  await page.bringToFront();
  await expect(button).toBeFocused();
});

test('a sign-in that ended inside a preview is said, and signing in brings the preview back', async ({ page, db }) => {
  test.slow();
  const { band, owner } = await preview(page, db);
  await page.goto(band, { waitUntil: 'networkidle' });
  await expect(inFrame(page).locator('[inert]')).toHaveCount(0);
  await accessible(page);
  await page.context().clearCookies();
  await page.getByRole('button', { name: 'In a list' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'You are signed out.' })).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);

  const other = await page.context().newPage();
  await forgetCodeTries(db, owner.id);
  await signIn(other, owner);
  await other.close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(inFrame(page).getByRole('heading', { level: 2 }).first()).toBeVisible();
  expect(page.url()).toContain(band);
});
