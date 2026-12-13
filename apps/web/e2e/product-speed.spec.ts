/**
 * How fast a product page reaches a phone: the first photo is the largest paint, comes early and
 * does not move, the page shifts little, and the zoom code is not downloaded until a photo is tapped.
 * The shop's own test products have no photos, so this one publishes a piece with three.
 */
import { catalogProducts } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { expect, test } from './admin-fixtures';
import { seedProduct } from './product-seed';
import { addOwnPerson } from './test-people';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

/** A phrase that is only in the zoom dialog's code. */
const ZOOM_CODE = 'Zoomed photo, scroll to look around';

test('the first photo is the largest paint, the page barely shifts and zoom code waits for a tap', async ({ page, db }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'measured on the phone profile only');
  test.slow();
  const person = await addOwnPerson(db, 'owner');
  const { product } = await seedProduct(db, {
    tracking: 'count',
    method: 'piece_rate',
    tag: `speed${person.id.slice(0, 8)}`,
    createdBy: person.id,
    photos: 3,
  });
  await db.update(catalogProducts).set({ state: 'published', publishedAt: new Date(), publishedBy: person.id }).where(eq(catalogProducts.id, product.id));

  // A slow phone: a fast 4G link and a CPU four times slower.
  const client = await page.context().newCDPSession(page);
  await client.send('Network.enable');
  await client.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const bodies: Promise<{ url: string; body: string }>[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() !== 'script') return;
    bodies.push(response.text().then((body) => ({ url: response.url(), body }), () => ({ url: response.url(), body: '' })));
  });
  await page.addInitScript(() => {
    const w = window as unknown as { __lcp: { url: string; time: number }[]; __cls: number };
    w.__lcp = [];
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { url: string; startTime: number }[]) w.__lcp.push({ url: entry.url, time: entry.startTime });
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!entry.hadRecentInput) w.__cls += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });

  await page.goto(`/products/${product.code.toLowerCase()}`, { waitUntil: 'networkidle' });
  const firstPhoto = page.getByRole('region', { name: /photos$/ }).getByRole('img').first();
  await expect(firstPhoto).toBeVisible();
  const firstSrc = new URL((await firstPhoto.evaluate((img) => (img as HTMLImageElement).currentSrc)) || '', page.url()).pathname;

  const { lcp, cls } = await page.evaluate(() => {
    const w = window as unknown as { __lcp: { url: string; time: number }[]; __cls: number };
    return { lcp: w.__lcp, cls: w.__cls };
  });
  const last = lcp[lcp.length - 1]!;
  expect(new URL(last.url).pathname).toBe(firstSrc);
  console.log(`product-speed: LCP ${Math.round(last.time)} ms, CLS ${cls.toFixed(4)}`);
  // The targets are 2500 ms and 0.1; a shared CI machine gets a looser hard bound for time.
  expect(last.time).toBeLessThan(process.env.CI ? 4000 : 2500);
  expect(cls).toBeLessThan(0.1);

  // No zoom code was sent with the page; a tap fetches it.
  expect((await Promise.all(bodies)).filter((script) => script.body.includes(ZOOM_CODE))).toEqual([]);
  await page.getByRole('button', { name: /^Zoom / }).first().click();
  await expect(page.getByRole('dialog', { name: /zoomed/ })).toBeVisible();
  await expect.poll(async () => (await Promise.all(bodies)).some((script) => script.body.includes(ZOOM_CODE))).toBe(true);
});
