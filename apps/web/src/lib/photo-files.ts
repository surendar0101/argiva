/**
 * The stored sizes of a photo and where staff screens load them from. Safe for the browser: the
 * server's picture processing uses the same widths.
 */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
/** A picture with more pixels than this is refused (its width times its height). */
export const MAX_PHOTO_PIXELS = 40_000_000;
export const MAX_ALT_LENGTH = 200;

/**
 * Whether this is an acceptable description of a photo: 1 to 200 characters of ordinary text. Control
 * and invisible characters are refused, except the zero-width joiner and non-joiner, which Indian
 * languages and emoji need. Used by the server and by practice.
 */
export function isPhotoAlt(text: string): boolean {
  const length = [...text].length;
  if (length < 1 || length > MAX_ALT_LENGTH) return false;
  return !/[\p{Cc}\p{Zl}\p{Zp}]|(?![\u200C\u200D])\p{Cf}/u.test(text);
}

/** For the product's own photos, and separately for each piece's. */
export const MAX_PHOTOS = 5;
/** How long an upload that was never finished holds one of those places. The link lasts 10 minutes. */
export const UPLOAD_MINUTES = 15;
export const PHOTO_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];

const PHOTO_WIDTHS = [400, 1200, 2000];

/** The widths kept for a picture this wide. A picture is never enlarged. */
export function variantWidths(width: number): number[] {
  return [...new Set(PHOTO_WIDTHS.map((target) => Math.min(target, width)))];
}

/** A photo as a screen shows it: the address and real size of the picture to load. */
export interface ShownPhoto {
  id: string;
  alt: string;
  src: string;
  width: number;
  height: number;
}

/** The smallest stored size, through the staff-only route. `width` and `height` are the largest's. */
export function smallPhoto(photo: { id: string; alt: string; keyPrefix: string; width: number; height: number }): ShownPhoto {
  const width = variantWidths(photo.width)[0]!;
  return {
    id: photo.id,
    alt: photo.alt,
    src: `/admin/photo-files/${photo.keyPrefix}/${width}.webp`,
    width,
    height: Math.max(1, Math.round((photo.height * width) / photo.width)),
  };
}
