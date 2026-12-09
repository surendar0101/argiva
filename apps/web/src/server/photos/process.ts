// Checks one uploaded picture and rewrites it as WebP. Nothing from the original file is kept except
// its pixels: it is turned upright, converted to sRGB and saved without any hidden data.
import sharp from 'sharp';
import { MAX_PHOTO_BYTES, MAX_PHOTO_PIXELS, variantWidths } from '../../lib/photo-files';

export { MAX_PHOTO_BYTES, MAX_PHOTO_PIXELS, variantWidths };
/** The largest side a WebP file can have. */
const MAX_WEBP_SIDE = 16_383;
/** A picture that takes longer than this is given up, so it cannot hold up the queue for ever. */
const TIMEOUT_SECONDS = 30;

// A small server: no cache of finished work, and one thread, to keep memory use predictable.
sharp.cache(false);
sharp.concurrency(1);

export type ProcessedPhoto =
  | {
      ok: true;
      /** Smallest first. */
      variants: { width: number; body: Buffer }[];
      /** The size of the largest variant. */
      width: number;
      height: number;
    }
  | { ok: false; reason: 'too_large' | 'wrong_type' | 'too_many_pixels' | 'unreadable' };

type Refusal = Extract<ProcessedPhoto, { ok: false }>;
const refuse = (reason: Refusal['reason']): Refusal => ({ ok: false, reason });

/** The type according to the first bytes of the file. Its name and declared type are not used. */
function sniff(input: Buffer): 'jpeg' | 'png' | 'webp' | null {
  const text = (from: number, to: number) => input.toString('latin1', from, to);
  if (text(0, 3) === '\xff\xd8\xff') return 'jpeg';
  if (text(0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  return null;
}

/** The image library reads an animated PNG as a still one, so its chunks are checked here. */
function isAnimatedPng(input: Buffer): boolean {
  // Each chunk is a length, a name, the data and a checksum. `acTL` comes before the first `IDAT`.
  for (let at = 8; at + 8 <= input.length; at += 12 + input.readUInt32BE(at)) {
    const name = input.toString('latin1', at + 4, at + 8);
    if (name === 'acTL') return true;
    if (name === 'IDAT') return false;
  }
  return false;
}

async function rewrite(input: Buffer, type: 'jpeg' | 'png' | 'webp'): Promise<ProcessedPhoto> {
  // Reads the header only, so the limit is checked here before any pixels are decoded.
  const header = await sharp(input, { limitInputPixels: false }).metadata();
  if (header.format !== type) return refuse('wrong_type');
  if ((header.pages ?? 1) > 1) return refuse('wrong_type');
  if (header.width * header.height > MAX_PHOTO_PIXELS) return refuse('too_many_pixels');

  const upright = header.autoOrient;
  const widths = variantWidths(upright.width);
  if (Math.round((upright.height * widths.at(-1)!) / upright.width) > MAX_WEBP_SIDE) return refuse('too_many_pixels');

  const variants: { width: number; body: Buffer }[] = [];
  let size = { width: 0, height: 0 };
  // One after another, so only one decoded copy is in memory.
  for (const width of widths) {
    // sharp converts an embedded colour profile to sRGB and writes no metadata unless asked to keep it.
    const { data, info } = await sharp(input, { failOn: 'error', limitInputPixels: MAX_PHOTO_PIXELS })
      .autoOrient()
      .resize({ width, withoutEnlargement: true })
      .toColourspace('srgb')
      // smartSubsample keeps colour edges closer to the original.
      .webp({ quality: 90, smartSubsample: true })
      .timeout({ seconds: TIMEOUT_SECONDS })
      .toBuffer({ resolveWithObject: true });
    variants.push({ width: info.width, body: data });
    size = { width: info.width, height: info.height };
  }
  return { ok: true, variants, ...size };
}

// Held on globalThis because the server can load more than one copy of this module.
const queue = globalThis as { argivaPhotoQueue?: Promise<unknown> };

function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const result = (queue.argivaPhotoQueue ?? Promise.resolve()).then(job);
  // The next picture starts whether this one succeeded or not.
  queue.argivaPhotoQueue = result.catch(() => undefined);
  return result;
}

export async function processPhoto(input: Buffer): Promise<ProcessedPhoto> {
  if (input.length > MAX_PHOTO_BYTES) return refuse('too_large');
  const type = sniff(input);
  if (!type || (type === 'png' && isAnimatedPng(input))) return refuse('wrong_type');
  return oneAtATime(() =>
    rewrite(input, type).catch((error: unknown) => {
      // The image library's own words, cut short; they describe the problem, never the pixels.
      const reason = error instanceof Error ? error.message.split('\n')[0]!.slice(0, 160) : 'unknown';
      console.error('photos: a picture could not be processed', reason);
      return refuse('unreadable');
    }),
  );
}
