// @vitest-environment node
import path from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';

// The share picture goes out from the live site, so it holds brand art only: no drawn or sample piece.
it('shows nothing but the night sky below the moon', async () => {
  const file = path.resolve(__dirname, '../public/images/shop/share.jpg');
  expect(await sharp(file).metadata()).toMatchObject({ width: 1200, height: 630 });
  for (const top of [440, 500, 560]) {
    // Across a thin strip of plain sky every pixel is nearly the same; a picture there would not be.
    const strip = await sharp(file).extract({ left: 700, top, width: 480, height: 2 }).png().toBuffer();
    const { channels } = await sharp(strip).stats();
    for (const channel of channels) expect(channel.stdev, `row ${top}`).toBeLessThan(4);
  }
});
