import { describe, expect, it } from 'vitest';
import { photoAlt, shopPhoto, thumbSrc, zoomSrc } from './shop-photos';

const PREFIX = 'photos/0b9f6c1e-5f7a-4d3e-8a11-2f6b7c9d0e11/4c1f0a52-9d3b-4e6a-b8c7-1a2b3c4d5e6f';
const row = (width: number, height = 1000, over = {}) => ({ keyPrefix: PREFIX, width, height, alt: 'A ring', sample: false, ...over });

describe('shopPhoto', () => {
  it('lists 400, 1200 and 2000 for a 2000-wide photo and loads 1200', () => {
    const photo = shopPhoto(row(2000, 1000));
    expect(photo.srcSet).toBe(`/${PREFIX}/400.webp 400w, /${PREFIX}/1200.webp 1200w, /${PREFIX}/2000.webp 2000w`);
    expect(photo.src).toBe(`/${PREFIX}/1200.webp`);
    expect(photo.width).toBe(1200);
    expect(photo.height).toBe(600);
  });

  it('lists 400 and 900 for a 900-wide photo and loads 900', () => {
    const photo = shopPhoto(row(900, 600));
    expect(photo.srcSet).toBe(`/${PREFIX}/400.webp 400w, /${PREFIX}/900.webp 900w`);
    expect(photo.src).toBe(`/${PREFIX}/900.webp`);
    expect([photo.width, photo.height]).toEqual([900, 600]);
  });

  it('never doubles the photos segment, and passes alt and sample on', () => {
    const photo = shopPhoto(row(1500, 1000, { sample: true }));
    expect(photo.src).not.toContain('/photos/photos');
    expect(photo.src.startsWith('/photos/')).toBe(true);
    expect(photo).toMatchObject({ alt: 'A ring', sample: true });
  });
});

describe('thumbSrc', () => {
  it('is the smallest stored size', () => {
    expect(thumbSrc(shopPhoto(row(2000)))).toBe(`/${PREFIX}/400.webp`);
    expect(thumbSrc(shopPhoto(row(300, 200)))).toBe(`/${PREFIX}/300.webp`);
  });
});

describe('photoAlt', () => {
  it('uses the owner\'s alt when written', () => {
    expect(photoAlt('Plain Chain', { alt: 'Chain on a linen cloth' }, 0, 3)).toBe('Chain on a linen cloth');
  });
  it('falls back to the name and position when the alt is empty or blank', () => {
    expect(photoAlt('Plain Chain', { alt: '' }, 1, 3)).toBe('Plain Chain, photo 2 of 3');
    expect(photoAlt('Plain Chain', { alt: '   ' }, 0, 1)).toBe('Plain Chain, photo 1 of 1');
  });
  it('never starts with "image of" or "picture of"', () => {
    expect(photoAlt('Plain Chain', { alt: 'Image of a chain' }, 0, 2)).toBe('a chain');
    expect(photoAlt('Plain Chain', { alt: 'Picture of ' }, 0, 2)).toBe('Plain Chain, photo 1 of 2');
    expect(photoAlt('Plain Chain', { alt: '' }, 0, 2)).not.toMatch(/image of/i);
  });
});

describe('zoomSrc', () => {
  it('is the widest stored size', () => {
    expect(zoomSrc(shopPhoto(row(2000)))).toBe(`/${PREFIX}/2000.webp`);
    expect(zoomSrc(shopPhoto(row(900, 600)))).toBe(`/${PREFIX}/900.webp`);
  });
  it('is src when there is no srcSet', () => {
    const photo = { ...shopPhoto(row(900, 600)), srcSet: '' };
    expect(zoomSrc(photo)).toBe(photo.src);
  });
});
