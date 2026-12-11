/**
 * A photo as the shop shows it, through the public route. Safe for the browser: it only builds
 * addresses from the stored sizes (`variantWidths`).
 */
import { variantWidths } from './photo-files';

/** The widest stored size a page loads by default; wider ones are offered through `srcSet`. */
const DEFAULT_WIDTH = 1200;

export interface ShopPhoto {
  src: string;
  srcSet: string;
  /** Of `src`, so the page can keep room for the picture before it loads. */
  width: number;
  height: number;
  alt: string;
  sample: boolean;
}

export function shopPhoto(row: { keyPrefix: string; width: number; height: number; alt: string; sample: boolean }): ShopPhoto {
  const widths = variantWidths(row.width);
  // `keyPrefix` already starts with `photos/`, which is also where the public route lives.
  const address = (width: number) => `/${row.keyPrefix}/${width}.webp`;
  const width = Math.min(DEFAULT_WIDTH, row.width);
  return {
    src: address(width),
    srcSet: widths.map((w) => `${address(w)} ${w}w`).join(', '),
    width,
    height: Math.max(1, Math.round((row.height * width) / row.width)),
    alt: row.alt,
    sample: row.sample,
  };
}

/** The smallest stored size (400 px wide, or the photo's own width when narrower): for the bag. */
export function thumbSrc(photo: ShopPhoto): string {
  return photo.srcSet.split(',')[0]!.trim().split(' ')[0]!;
}
