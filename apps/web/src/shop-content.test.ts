import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { shopContent, type Picture } from './shop-content';

const publicDir = path.resolve(__dirname, '../public');
const pictures = (): Picture[] => [...Object.values(shopContent.openings), ...(shopContent.wornPicture ? [shopContent.wornPicture] : [])];

describe('shop content', () => {
  it('names the shop and its headline', () => {
    expect(shopContent.name).toBe('ARGIVA');
    expect(shopContent.headline).toBe('Generations of Silver. A New Story to Wear.');
  });

  it('has every picture file under public, with a description and a size', () => {
    expect(pictures().length).toBeGreaterThan(0);
    for (const picture of pictures()) {
      expect(picture.src.startsWith('/images/shop/'), picture.src).toBe(true);
      expect(existsSync(path.join(publicDir, picture.src)), picture.src).toBe(true);
      expect(picture.alt.trim().length, picture.src).toBeGreaterThan(0);
      expect(picture.width).toBeGreaterThan(0);
      expect(picture.height).toBeGreaterThan(0);
    }
  });

  // A real photo of ARGIVA's own is not a sample and needs no credit; only borrowed pictures do.
  it('credits the borrowed worn photo while it is used, and links every credit', () => {
    const worn = shopContent.wornPicture;
    if (worn?.src === '/images/shop/walk2.webp') expect(worn.credit?.text).toMatch(/CC BY-SA 4\.0/);
    for (const { credit, src } of pictures()) if (credit) expect(credit.href, src).toMatch(/^https:\/\//);
  });

  it('has positive, ascending price shelves', () => {
    const shelves = shopContent.priceShelvesRupees;
    expect(shelves.length).toBeGreaterThan(0);
    for (const [i, shelf] of shelves.entries()) {
      expect(shelf).toBeGreaterThan(0);
      if (i > 0) expect(shelf).toBeGreaterThan(shelves[i - 1]!);
    }
  });

  it('opens the lead collection with a picture', () => {
    expect(shopContent.leadCollection).toBe('anklets');
    expect(shopContent.openings[shopContent.leadCollection]).toBeDefined();
  });

  it('suggests searches', () => {
    expect(shopContent.suggestedSearches).toEqual(['anklets', 'rings', 'jhumkas', 'gifts']);
  });
});
