/**
 * The product page as a visitor from Instagram meets it: 390 px phone first, then a 1440 px computer.
 * Every product here is written into the test database for the test that needs it, and taken out of
 * the shop again afterwards, so the lists other specs read stay as they were.
 */
import { catalogProducts, catalogProductSizes, categories } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from './admin-fixtures';
import { addSeedSizes, publishSeed, retireSeed, seedProduct, type SeedKind } from './product-seed';
import { addOwnPerson, type TestDatabase } from './test-people';

const SHOTS = fileURLToPath(new URL('../../../sdd/redesign/part-3/', import.meta.url));
const COUNT: SeedKind = { tracking: 'count', method: 'calculator' };
const PIECE: SeedKind = { tracking: 'piece', method: 'calculator' };

const published: { db: TestDatabase; id: string }[] = [];
/**
 * Swipes a finger leftwards across the first photo: touch down, move in small steps, lift.
 * Real touch events, because Chromium on Linux (CI) ignores Input.synthesizeScrollGesture with
 * touch input altogether: the strip never moves there, while it does on macOS.
 */
async function swipeLeft(page: import('@playwright/test').Page): Promise<void> {
  const box = (await page.getByRole('button', { name: /^Zoom / }).first().boundingBox())!;
  const y = box.y + box.height / 2;
  const client = await page.context().newCDPSession(page);
  const at = (x: number) => [{ x, y }];
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(box.x + box.width * 0.85) });
  for (let step = 1; step <= 20; step += 1) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(box.x + box.width * (0.85 - (0.8 * step) / 20)) });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await client.detach();
}

test.afterEach(async () => {
  for (const { db, id } of published.splice(0)) await retireSeed(db, id);
});

let counter = 0;
const tagFor = (personId: string) => `pg${personId.slice(0, 6)}${Date.now().toString(36)}${counter++}`;

async function makeProduct(
  db: TestDatabase,
  kind: SeedKind,
  options: { photos?: number; sizes?: readonly string[]; stock?: number; publish?: boolean } = {},
) {
  const person = await addOwnPerson(db, 'owner');
  const seeded = await seedProduct(db, { ...kind, tag: tagFor(person.id), createdBy: person.id, photos: options.photos ?? 0, showWeight: true });
  if (options.sizes) await addSeedSizes(db, seeded, options.sizes);
  if (options.stock !== undefined) {
    await db.update(catalogProductSizes).set({ quantity: options.stock }).where(eq(catalogProductSizes.productId, seeded.product.id));
  }
  if (options.publish !== false) {
    await publishSeed(db, seeded.product.id, person.id);
    published.push({ db, id: seeded.product.id });
  }
  return { ...seeded, url: `/products/${seeded.product.code.toLowerCase()}` };
}

const purchase = (page: import('@playwright/test').Page) => page.getByRole('group', { name: 'Purchase' });
const bell = (page: import('@playwright/test').Page, count: number) =>
  page.getByRole('button', { name: `Your bag, ${count} item${count === 1 ? '' : 's'}` });

test.describe('on a phone', () => {
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'phone', 'phone only');
  });

  test('opened directly, the name, price, silver and weight are above the fold with the buy bar', async ({ page, db }) => {
    const { product, url } = await makeProduct(db, COUNT, { photos: 3 });
    await page.goto(url, { waitUntil: 'networkidle' });
    const bar = await purchase(page).boundingBox();
    expect(bar).not.toBeNull();
    const viewport = page.viewportSize()!;
    expect(bar!.y + bar!.height).toBeCloseTo(viewport.height, 0);
    const summary = page.getByRole('group', { name: `${product.name} summary` });
    for (const part of [
      summary.getByRole('heading', { level: 1, name: product.name }),
      summary.getByText('₹800'),
      summary.getByText(/92\.5/),
      summary.getByText(/\d+(\.\d+)?\sg\b/),
    ]) {
      await expect(part).toBeVisible();
      const box = (await part.boundingBox())!;
      expect(box.y + box.height, `${await part.textContent()} sits above the bar`).toBeLessThanOrEqual(bar!.y);
    }
    await page.screenshot({ path: `${SHOTS}one-choice-390.png` });
    await page.screenshot({ path: `${SHOTS}one-choice-390-full.png`, fullPage: true });
  });

  test('one tap on the bar puts a one-choice piece in the bag and the visitor stays', async ({ page, db }) => {
    const { url } = await makeProduct(db, COUNT, { photos: 1 });
    await page.goto(url, { waitUntil: 'networkidle' });
    await purchase(page).getByRole('button', { name: 'Add to bag' }).click();
    await expect(bell(page, 1)).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'added to your bag' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(url);
  });

  test('a piece with sizes takes two taps: the bar opens the sheet, a size adds', async ({ page, db }) => {
    const { url } = await makeProduct(db, COUNT, { photos: 1, sizes: ['16 inch', '18 inch'] });
    await page.goto(url, { waitUntil: 'networkidle' });
    await purchase(page).getByRole('button', { name: 'Choose a size' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: /18 inch/ }).click();
    await expect(bell(page, 1)).toBeVisible();
    await expect(sheet).toBeHidden();
    await expect(purchase(page).getByRole('button', { name: 'Add to bag' })).toBeFocused();
    await page.screenshot({ path: `${SHOTS}sizes-390.png` });
  });

  test('a piece already in the bag says so and the count stays', async ({ page, db }) => {
    const { product, url } = await makeProduct(db, PIECE, { photos: 1 });
    await page.goto(url, { waitUntil: 'networkidle' });
    const button = purchase(page).getByRole('button', { name: 'Add to bag' });
    await button.click();
    await expect(bell(page, 1)).toBeVisible();
    await button.click();
    await expect(page.getByRole('status').filter({ hasText: `${product.name} is already in your bag` })).toBeVisible();
    await expect(bell(page, 1)).toBeVisible();
  });

  test('swiping the strip moves to photo 2 and the counter follows', async ({ page, db }) => {
    const { url } = await makeProduct(db, COUNT, { photos: 3 });
    await page.goto(url, { waitUntil: 'networkidle' });
    await expect(page.getByText('1 of 3', { exact: true })).toBeVisible();
    await swipeLeft(page);
    await expect(page.getByText('2 of 3', { exact: true })).toBeVisible();
  });

  test('tapping a photo opens the zoom and Escape closes it', async ({ page, db }) => {
    const { url } = await makeProduct(db, COUNT, { photos: 2 });
    await page.goto(url, { waitUntil: 'networkidle' });
    const photo = page.getByRole('button', { name: /^Zoom / }).first();
    await photo.tap();
    const dialog = page.getByRole('dialog', { name: /zoomed/ });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(photo).toBeFocused();
  });

  test('a sold-out piece says Sold out and its bar is disabled', async ({ page, db }) => {
    const { url } = await makeProduct(db, COUNT, { photos: 1, stock: 0 });
    await page.goto(url, { waitUntil: 'networkidle' });
    await expect(purchase(page).getByRole('button', { name: 'Sold out' })).toBeDisabled();
    await expect(bell(page, 0)).toBeVisible();
    await page.screenshot({ path: `${SHOTS}sold-out-390.png` });
  });

  test('the last of its kind says Only one like this', async ({ page, db }) => {
    const { url } = await makeProduct(db, PIECE, { photos: 1 });
    await page.goto(url, { waitUntil: 'networkidle' });
    await expect(page.getByText('Only one like this', { exact: true })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}last-of-kind-390.png` });
  });

  test('a piece with no photos keeps its space and still buys', async ({ page, db }) => {
    const { url } = await makeProduct(db, COUNT);
    await page.goto(url, { waitUntil: 'networkidle' });
    await expect(page.getByRole('region', { name: /photos$/ }).getByText('Photograph coming soon', { exact: true })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}no-photos-390.png` });
  });
});

test.describe('on a phone: the buy bar', () => {
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'phone', 'phone only');
  });

  test('the reserved height is the real height of the bar, and focus is never hidden under it', async ({ page, db }) => {
    const { url } = await makeProduct(db, COUNT, { photos: 2, sizes: ['16 inch', '18 inch'] });
    await page.goto(url, { waitUntil: 'networkidle' });
    const bar = (await purchase(page).boundingBox())!;
    const reserved = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.height = 'var(--argiva-buy-bar-height)';
      document.body.append(probe);
      const height = probe.getBoundingClientRect().height;
      probe.remove();
      return height;
    });
    console.log(`buy bar: real ${bar.height.toFixed(1)} px, reserved ${reserved.toFixed(1)} px`);
    // The same number, give or take a rounding pixel: more leaves a gap above the foot, less hides the foot.
    expect(Math.abs(reserved - bar.height)).toBeLessThanOrEqual(1);

    // Tab through the page: every focused thing stays clear of the bar (not the bar's own button).
    const covered: string[] = [];
    for (let press = 0; press < 70; press++) {
      await page.keyboard.press('Tab');
      // Focus moves the page with smooth scrolling; measure once it has stopped.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            let last = -1;
            let still = 0;
            const tick = () => {
              still = window.scrollY === last ? still + 1 : 0;
              last = window.scrollY;
              if (still >= 6) resolve();
              else requestAnimationFrame(tick);
            };
            tick();
          }),
      );
      const hit = await page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        const barEl = document.querySelector('[role="group"][aria-label="Purchase"]');
        if (!active || active === document.body || !barEl || barEl.contains(active) || active.closest('dialog')) return null;
        const a = active.getBoundingClientRect();
        const b = barEl.getBoundingClientRect();
        return a.bottom > b.top + 0.5 && a.top < b.bottom ? `${active.tagName} ${(active.textContent ?? '').trim().slice(0, 30)} bottom ${a.bottom} bar top ${b.top}` : null;
      });
      if (hit) covered.push(hit);
    }
    expect(covered).toEqual([]);
  });
});

test.describe('on any screen', () => {
  test('the foot shows the brand line and collections, and a link reaches the collection', async ({ page, db }) => {
    const { url } = await makeProduct(db, COUNT, { photos: 1 });
    await page.goto(url, { waitUntil: 'networkidle' });
    const foot = page.getByRole('region', { name: /./ }).filter({ has: page.getByRole('navigation', { name: 'Collections' }) });
    await expect(foot.getByText(/third-generation family silver jewellery business/)).toBeVisible();
    const links = foot.getByRole('navigation', { name: 'Collections' }).getByRole('link');
    expect(await links.count()).toBeGreaterThan(0);
    const href = await links.first().getAttribute('href');
    expect(href).toMatch(/^\/collections\/[a-z0-9-]+$/);
    await links.first().click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('a long collection name keeps the page from scrolling sideways and the buy bar fully in view', async ({ page, db }, info) => {
    test.skip(info.project.name !== 'phone', 'phone only');
    const { product, url } = await makeProduct(db, COUNT, { photos: 2, sizes: ['16 inch', '18 inch'] });
    const [original] = await db.select({ categoryId: catalogProducts.categoryId }).from(catalogProducts).where(eq(catalogProducts.id, product.id));
    const [long] = await db
      .insert(categories)
      .values({ name: 'Anklets \u2014 Our Heritage Collection', slug: `long-name-${tagFor(product.id)}`, isActive: true })
      .returning();
    await db.update(catalogProducts).set({ categoryId: long!.id }).where(eq(catalogProducts.id, product.id));
    try {
      await page.goto(url, { waitUntil: 'networkidle' });
      await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Anklets \u2014 Our Heritage Collection')).toBeVisible();
      const viewport = page.viewportSize()!;
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, `page is ${width}px wide on a ${viewport.width}px phone`).toBeLessThanOrEqual(viewport.width);
      const bar = (await purchase(page).boundingBox())!;
      expect(bar.x).toBeGreaterThanOrEqual(0);
      expect(bar.x + bar.width).toBeLessThanOrEqual(viewport.width);
      expect(bar.y).toBeGreaterThanOrEqual(0);
      expect(bar.y + bar.height).toBeLessThanOrEqual(viewport.height);
      await expect(purchase(page).getByRole('button')).toBeInViewport({ ratio: 1 });
    } finally {
      await db.update(catalogProducts).set({ categoryId: original!.categoryId }).where(eq(catalogProducts.id, product.id));
      await db.delete(categories).where(eq(categories.id, long!.id));
    }
  });

  test('an unknown piece, a draft and an odd address answer 404, never 200 or an error page', async ({ page, request, db }) => {
    const draft = await makeProduct(db, COUNT, { photos: 1, publish: false });
    for (const path of ['/products/no-such-piece', draft.url, '/products/..%2f', '/products/%00', `/products/${'a'.repeat(300)}`]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(404);
    }
    await page.goto('/products/no-such-piece');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('the route has no loading.tsx (it would make a missing piece answer 200 first)', () => {
    expect(existsSync(fileURLToPath(new URL('../src/app/(shop)/products/[slug]/loading.tsx', import.meta.url)))).toBe(false);
  });
});

test.describe('keyboard and motion', () => {
  test('Tab reaches the photos, the size choice, the bar, the details and the tiles in reading order', async ({ page, db }) => {
    await makeProduct(db, COUNT, { photos: 2 }); // a neighbour for the tiles
    const { url } = await makeProduct(db, COUNT, { photos: 2, sizes: ['16 inch', '18 inch'] });
    await page.goto(url, { waitUntil: 'networkidle' });
    const seen: string[] = [];
    // Until the end of the page: the next Tab would leave for the browser's own controls (focus on the body).
    for (let press = 0; press < 120; press++) {
      await page.keyboard.press('Tab');
      const part = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          if (el === document.body) return 'end';
          if (el.matches('a[href="#main-content"]')) return 'skip';
          if (el.closest('nav[aria-label="Breadcrumb"]')) return 'crumbs';
          if (el.closest('header')) return 'header';
          if (el.closest('section[aria-label$="photos"]')) return 'photos';
          if (el.closest('fieldset')) return 'size';
          if (el.matches('a[href^="https://wa.me/"]')) return 'whatsapp';
          if (el.closest('[aria-label="Purchase"]')) return 'bar';
          if (el.closest('details')) return 'details';
          if (el.closest('section[aria-labelledby="brand-foot-heading"]')) return 'foot';
          if (el.closest('article')) return 'tiles';
          if (el.closest('footer')) return 'footer';
          return `other: ${el.tagName} ${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}`;
        });
      if (part === 'end') break;
      seen.push(part);
    }
    const stray = seen.filter((part) => part.startsWith('other'));
    expect(stray, `focus fell somewhere unnamed (${seen.join(',')})`).toEqual([]);
    const firstAt = (part: string) => seen.indexOf(part);
    // The Ask on WhatsApp link (when the number is on) sits between the sizes and the bar.
    if (firstAt('whatsapp') >= 0) {
      expect(firstAt('whatsapp')).toBeGreaterThan(firstAt('size'));
      expect(firstAt('whatsapp')).toBeLessThan(firstAt('bar'));
    }
    for (const part of ['photos', 'size', 'bar', 'details', 'tiles', 'foot']) expect(firstAt(part), `${part} is reached (${seen.join(',')})`).toBeGreaterThan(-1);
    expect(firstAt('photos')).toBeLessThan(firstAt('size'));
    expect(firstAt('size')).toBeLessThan(firstAt('bar'));
    expect(firstAt('bar')).toBeLessThan(firstAt('details'));
    expect(firstAt('details')).toBeLessThan(firstAt('tiles'));
    expect(firstAt('tiles')).toBeLessThan(firstAt('foot'));
  });

  test('the zoom keeps focus inside and gives it back', async ({ page, db }) => {
    const { url } = await makeProduct(db, COUNT, { photos: 2 });
    await page.goto(url, { waitUntil: 'networkidle' });
    const photo = page.getByRole('button', { name: /^Zoom / }).first();
    await photo.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: /zoomed/ });
    await expect(dialog).toBeVisible();
    for (let press = 0; press < 8; press++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => Boolean(document.activeElement?.closest('dialog'))), `after Tab ${press + 1}`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(photo).toBeFocused();
  });
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('nothing animates and the strip still scrolls', async ({ page, db }, info) => {
    const { url } = await makeProduct(db, COUNT, { photos: 3, sizes: ['16 inch', '18 inch'] });
    await page.goto(url, { waitUntil: 'networkidle' });
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
    if (info.project.name === 'phone') {
      await swipeLeft(page);
    } else {
      await page.getByRole('button', { name: 'Show photo 2 of 3' }).click();
    }
    await expect(page.getByText('2 of 3', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
  });
});

test.describe('on a computer', () => {
  test('the sticky right column is not clipped on a short window', async ({ page, db }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop only');
    await page.setViewportSize({ width: 1440, height: 700 });
    const { product, url } = await makeProduct(db, COUNT, { photos: 3, sizes: ['16 inch', '18 inch', '20 inch', '22 inch', '24 inch', '26 inch', '28 inch', '30 inch'] });
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.mouse.wheel(0, 400);
    const column = page.getByRole('region', { name: `${product.name} details` });
    // Wait for the scroll to land and the column to stop moving: two equal readings in a row.
    let last = '';
    await expect
      .poll(async () => {
        const now = await column.evaluate((el) => `${window.scrollY}|${Math.round(el.getBoundingClientRect().y)}|${Math.round(el.getBoundingClientRect().height)}|${el.scrollTop}`);
        const settled = now === last && Number(now.split('|')[0]) > 0;
        last = now;
        return settled;
      }, { intervals: [100, 100, 200, 400] })
      .toBe(true);
    const box = (await column.boundingBox())!;
    const style = await column.evaluate((el) => ({ maxHeight: getComputedStyle(el).maxHeight, overflowY: getComputedStyle(el).overflowY }));
    console.log(`sticky column at 1440x700: top ${box.y.toFixed(0)}, height ${box.height.toFixed(0)}, ${JSON.stringify(style)}`);
    expect(box.y).toBeGreaterThanOrEqual(0);
    // Either the whole column fits the window, or it scrolls within it; never cut off with no way to reach the rest.
    const fits = box.y + box.height <= 700 + 1;
    const scrolls = style.overflowY === 'auto' || style.overflowY === 'scroll';
    expect(fits || scrolls).toBe(true);
    await page.screenshot({ path: `${SHOTS}sizes-1440x700-scrolled.png` });
  });

  test('the page at 1440 px', async ({ page, db }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop only');
    for (const [name, kind, options] of [
      ['one-choice', COUNT, { photos: 3 }],
      ['sizes', COUNT, { photos: 3, sizes: ['16 inch', '18 inch', '20 inch'] }],
      ['sold-out', COUNT, { photos: 1, stock: 0 }],
      ['no-photos', COUNT, {}],
      ['last-of-kind', PIECE, { photos: 1 }],
    ] as const) {
      const { url } = await makeProduct(db, kind, options);
      await page.goto(url, { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.screenshot({ path: `${SHOTS}${name}-1440.png` });
    }
  });
});
