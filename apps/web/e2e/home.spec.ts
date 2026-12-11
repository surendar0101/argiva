import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('tapping a collection changes the piece, the button and the pressed name', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  const rings = page.getByRole('group', { name: 'Collections' }).getByRole('button', { name: 'Rings', exact: true });
  await rings.click();
  await expect(rings).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: 'Shop rings' })).toHaveAttribute('href', '/collections/rings');
  await page.getByRole('link', { name: 'Shop rings' }).click();
  await expect(page).toHaveURL(/\/collections\/rings$/);
});

const SCREENS: [number, number][] = [
  [390, 844],
  [360, 640],
  [1440, 900],
];

for (const [width, height] of SCREENS) {
  test(`the first screen at ${width}x${height} holds the piece, headline, button and collection names`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/', { waitUntil: 'networkidle' });
    for (const target of [
      page.getByRole('heading', { level: 1 }),
      page.getByRole('link', { name: /^Shop / }).first(),
      page.getByRole('group', { name: 'Collections' }).getByRole('button').first(),
    ]) {
      const box = await target.boundingBox();
      expect(box, 'in the first screen').not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test.describe('with motion allowed', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });
  test('the home page has no serious accessibility violations', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.filter((one) => one.impact === 'serious' || one.impact === 'critical').map((one) => one.id)).toEqual([]);
  });
});

// The heading and "Shop all" are white; they must sit on the solid sky with room to spare, so the
// fade to day never reaches them (white on the fade falls under 4.5:1 within a few pixels).
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px the new-pieces heading and Shop all keep 1.5rem of solid sky below them`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/', { waitUntil: 'networkidle' });
    const room = await page.evaluate(() => {
      const section = document.querySelector<HTMLElement>('#new');
      if (!section) return null;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const style = getComputedStyle(section);
      const solid = style.getPropertyValue('--new-solid').trim();
      if (!solid.endsWith('rem')) return { error: `--new-solid is "${solid}"` };
      const top = section.getBoundingClientRect().top;
      const bottoms = ['#new-title', '#new a[href="/shop"]'].map((selector) => document.querySelector(selector)!.getBoundingClientRect().bottom - top);
      return { remsLeft: (parseFloat(solid) * rem - Math.max(...bottoms)) / rem };
    });
    expect(room, 'the new-pieces section is on the home page').not.toBeNull();
    expect(room).not.toHaveProperty('error');
    expect((room as { remsLeft: number }).remsLeft).toBeGreaterThanOrEqual(1.5);
  });
}
