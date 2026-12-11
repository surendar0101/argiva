import type { Picture } from '../shop-content';
import type { ShopPhoto } from './shop-photos';

/** What the opening shows for a collection: a drawn or real piece floating before the moon, or a photo inside it. */
export interface OpeningPicture {
  kind: 'piece' | 'photo';
  src: string;
  srcSet?: string;
  alt: string;
  width: number;
  height: number;
  /** A stand-in, not the real piece: the page says "Sample". */
  sample: boolean;
}

/**
 * Which picture opens a collection. A picture that is not a sample first; else, outside production,
 * the sample one; else the collection's newest product photo; else none. The live shop never shows
 * a sample opening. `production` comes from the server's settings, never from a component.
 */
export function openingPictureOf(opening: Picture | undefined, newestPhoto: ShopPhoto | null, production: boolean): OpeningPicture | null {
  if (opening && (!opening.sample || !production)) {
    return { kind: 'piece', src: opening.src, alt: opening.alt, width: opening.width, height: opening.height, sample: opening.sample };
  }
  if (newestPhoto) {
    return { kind: 'photo', src: newestPhoto.src, srcSet: newestPhoto.srcSet, alt: newestPhoto.alt, width: newestPhoto.width, height: newestPhoto.height, sample: newestPhoto.sample };
  }
  return null;
}
