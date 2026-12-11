import { describe, expect, test } from 'vitest';
import type { Picture } from '../shop-content';
import { openingPictureOf } from './opening-pictures';
import type { ShopPhoto } from './shop-photos';

const sample: Picture = { src: '/images/shop/anklet.webp', alt: 'A drawn anklet', width: 900, height: 624, sample: true };
const real: Picture = { src: '/images/shop/real.webp', alt: 'A real anklet', width: 900, height: 624, sample: false };
const photo: ShopPhoto = { src: '/photos/p/1200.webp', srcSet: '/photos/p/400.webp 400w', width: 1200, height: 1500, alt: 'A ring on cloth', sample: false };

describe('openingPictureOf', () => {
  test('a picture that is not a sample is used everywhere, even over a product photo', () => {
    expect(openingPictureOf(real, photo, true)).toMatchObject({ kind: 'piece', src: real.src, sample: false });
    expect(openingPictureOf(real, null, false)).toMatchObject({ kind: 'piece', src: real.src });
  });

  test('a sample picture is used outside production, marked as a sample', () => {
    expect(openingPictureOf(sample, photo, false)).toMatchObject({ kind: 'piece', src: sample.src, sample: true });
  });

  test('in production a sample picture is never used: the newest product photo is, else nothing', () => {
    expect(openingPictureOf(sample, photo, true)).toMatchObject({ kind: 'photo', src: photo.src, srcSet: photo.srcSet, alt: 'A ring on cloth', sample: false });
    expect(openingPictureOf(sample, null, true)).toBeNull();
  });

  test('with no opening picture the product photo is used, and with neither there is none', () => {
    expect(openingPictureOf(undefined, photo, false)).toMatchObject({ kind: 'photo', src: photo.src });
    expect(openingPictureOf(undefined, null, false)).toBeNull();
  });

  test('a photo that is itself a sample keeps its mark', () => {
    expect(openingPictureOf(undefined, { ...photo, sample: true }, false)?.sample).toBe(true);
  });
});
