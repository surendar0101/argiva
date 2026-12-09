// @vitest-environment node
// Every picture here is made by the test itself.
import { crc32, deflateSync } from 'node:zlib';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { MAX_PHOTO_BYTES, processPhoto, variantWidths } from './process';

type Rgb = { r: number; g: number; b: number };
const SILVER: Rgb = { r: 196, g: 199, b: 204 };
const RED: Rgb = { r: 200, g: 40, b: 60 };
const BLUE: Rgb = { r: 30, g: 60, b: 190 };

const flat = (width: number, height: number, background: Rgb = SILVER) =>
  sharp({ create: { width, height, channels: 3, background } });

/** Left half red, right half blue. */
async function halves(width: number, height: number) {
  const left = await flat(width / 2, height, RED)
    .png()
    .toBuffer();
  return flat(width, height, BLUE).composite([{ input: left, left: 0, top: 0 }]);
}

async function pixel(image: Buffer, x: number, y: number): Promise<Rgb> {
  const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
  const at = (y * info.width + x) * info.channels;
  return { r: data[at]!, g: data[at + 1]!, b: data[at + 2]! };
}

function expectColour(actual: Rgb, expected: Rgb, tolerance = 6) {
  for (const channel of ['r', 'g', 'b'] as const) {
    expect(Math.abs(actual[channel] - expected[channel]), `${channel} of ${JSON.stringify(actual)}`).toBeLessThanOrEqual(tolerance);
  }
}

function webpChunks(file: Buffer): string[] {
  const names: string[] = [];
  for (let at = 12; at + 8 <= file.length; ) {
    names.push(file.toString('latin1', at, at + 4));
    const size = file.readUInt32LE(at + 4);
    at += 8 + size + (size % 2);
  }
  return names;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, check]);
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A few dozen bytes whose header claims any size, with almost no picture data. */
function pngClaiming(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(Buffer.alloc(64))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A JPEG carrying a location, camera details, XMP, IPTC and a colour profile. */
async function jpegFullOfHiddenData(): Promise<Buffer> {
  const jpeg = await flat(600, 400)
    .withIccProfile('p3')
    .withExif({
      IFD0: { Make: 'SecretCameraMake', Copyright: 'SecretOwnerName' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 3230/100' },
    })
    .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"><secret>SecretXmpNote</secret></x:xmpmeta>')
    .jpeg()
    .toBuffer();
  // IPTC (APP13), which sharp cannot write itself: a caption.
  const caption = Buffer.from('SecretIptcCaption', 'latin1');
  const record = Buffer.concat([Buffer.from([0x1c, 0x02, 0x78, 0x00, caption.length]), caption]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(record.length);
  const payload = Buffer.concat([
    Buffer.from('Photoshop 3.0\x008BIM\x04\x04\x00\x00', 'latin1'),
    size,
    record,
    Buffer.alloc(record.length % 2),
  ]);
  const marker = Buffer.from([0xff, 0xed, 0, 0]);
  marker.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), marker, payload, jpeg.subarray(2)]);
}

async function accepted(input: Buffer) {
  const result = await processPhoto(input);
  if (!result.ok) throw new Error(`refused: ${result.reason}`);
  return result;
}

const refused = (reason: string) => ({ ok: false, reason });

describe('hidden data', () => {
  it('removes EXIF, location, XMP, IPTC and the colour profile from every size', async () => {
    const input = await jpegFullOfHiddenData();
    const before = await sharp(input).metadata();
    expect(before.exif).toBeDefined();
    expect(before.xmp).toBeDefined();
    expect(before.iptc).toBeDefined();
    expect(before.icc).toBeDefined();

    const { variants } = await accepted(input);

    expect(variants.length).toBeGreaterThan(0);
    for (const { body } of variants) {
      const after = await sharp(body).metadata();
      expect(after.format).toBe('webp');
      expect(after.space).toBe('srgb');
      expect(after.exif).toBeUndefined();
      expect(after.xmp).toBeUndefined();
      expect(after.iptc).toBeUndefined();
      expect(after.icc).toBeUndefined();
      expect(after.orientation).toBeUndefined();
      expect(webpChunks(body).filter((name) => !['VP8 ', 'VP8L', 'VP8X', 'ALPH'].includes(name))).toEqual([]);
      expect(body.toString('latin1')).not.toMatch(/Secret|GPS|Exif/);
    }
  });
});

describe('orientation', () => {
  it('turns a sideways phone picture upright', async () => {
    // Stored 600 x 400 with "rotate 90 degrees clockwise to show".
    const input = await (await halves(600, 400)).withMetadata({ orientation: 6 }).jpeg().toBuffer();

    const result = await accepted(input);

    expect([result.width, result.height]).toEqual([400, 600]);
    const body = result.variants.at(-1)!.body;
    const meta = await sharp(body).metadata();
    expect([meta.width, meta.height]).toEqual([400, 600]);
    expectColour(await pixel(body, 200, 100), RED);
    expectColour(await pixel(body, 200, 500), BLUE);
  });

  it('turns an upside-down picture upright', async () => {
    const input = await (await halves(600, 400)).withMetadata({ orientation: 3 }).jpeg().toBuffer();

    const body = (await accepted(input)).variants.at(-1)!.body;

    expectColour(await pixel(body, 100, 200), BLUE);
    expectColour(await pixel(body, 500, 200), RED);
  });

  it('chooses sizes by the upright width', async () => {
    // Stored 3000 wide, but only 1000 wide once upright.
    const input = await flat(3000, 1000).withMetadata({ orientation: 6 }).jpeg().toBuffer();

    const result = await accepted(input);

    expect(result.variants.map((variant) => variant.width)).toEqual([400, 1000]);
    expect([result.width, result.height]).toEqual([1000, 3000]);
  });
});

describe('colour', () => {
  it.each(['jpeg', 'png', 'webp'] as const)('keeps the colour of an sRGB %s', async (format) => {
    const input = await flat(600, 400).toFormat(format).toBuffer();

    const body = (await accepted(input)).variants[0]!.body;

    expectColour(await pixel(body, 200, 100), SILVER, 3);
  });

  it('converts a wide-gamut profile to sRGB instead of just dropping it', async () => {
    const input = await flat(600, 400, RED).withIccProfile('p3').jpeg({ quality: 100 }).toBuffer();
    // The numbers stored in the file are not the sRGB ones.
    const stored = await sharp(input, { ignoreIcc: true }).raw().toBuffer();
    expect(Math.abs(stored[0]! - RED.r)).toBeGreaterThan(10);

    const body = (await accepted(input)).variants[0]!.body;

    expectColour(await pixel(body, 200, 100), RED, 5);
  });

  it('turns a CMYK JPEG into sRGB', async () => {
    const input = await flat(600, 400).toColourspace('cmyk').jpeg().toBuffer();

    const meta = await sharp((await accepted(input)).variants[0]!.body).metadata();

    expect([meta.space, meta.channels]).toEqual(['srgb', 3]);
  });

  it('keeps transparency', async () => {
    const input = await sharp({ create: { width: 500, height: 500, channels: 4, background: { ...SILVER, alpha: 0 } } })
      .png()
      .toBuffer();

    const meta = await sharp((await accepted(input)).variants[0]!.body).metadata();

    expect(meta.hasAlpha).toBe(true);
  });
});

describe('sizes', () => {
  it.each([
    [300, [300]],
    [400, [400]],
    [800, [400, 800]],
    [1200, [400, 1200]],
    [3000, [400, 1200, 2000]],
  ])('makes the right sizes for a picture %i wide', async (width, expected) => {
    const input = await flat(width, width / 2)
      .jpeg()
      .toBuffer();

    const result = await accepted(input);

    expect(result.variants.map((variant) => variant.width)).toEqual(expected);
    for (const variant of result.variants) {
      const meta = await sharp(variant.body).metadata();
      expect([meta.format, meta.width]).toEqual(['webp', variant.width]);
    }
    // The reported size is the largest one kept, and gives back the same list.
    expect([result.width, result.height]).toEqual([expected.at(-1), expected.at(-1)! / 2]);
    expect(variantWidths(result.width)).toEqual(expected);
  });
});

describe('what is refused', () => {
  it('refuses more than 10 MB without looking inside', async () => {
    const input = Buffer.alloc(MAX_PHOTO_BYTES + 1);
    input.set([0xff, 0xd8, 0xff]);

    expect(MAX_PHOTO_BYTES).toBe(10 * 1024 * 1024);
    expect(await processPhoto(input)).toEqual(refused('too_large'));
    expect(await processPhoto(input.subarray(0, MAX_PHOTO_BYTES))).toEqual(refused('unreadable'));
  });

  const ftyp = (brand: string) => Buffer.from(`\x00\x00\x00\x18ftyp${brand}\x00\x00\x00\x00mif1${brand}`, 'latin1');

  it.each([
    ['HEIC', () => ftyp('heic')],
    ['AVIF', () => flat(20, 20).avif().toBuffer()],
    ['GIF', () => flat(20, 20).gif().toBuffer()],
    ['TIFF', () => flat(20, 20).tiff().toBuffer()],
    ['SVG', () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')],
    ['PDF', () => Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n')],
    ['text', () => Buffer.from('this is not a picture')],
    ['an empty file', () => Buffer.alloc(0)],
  ])('refuses %s as the wrong type, whatever it is named', async (_name, make) => {
    expect(await processPhoto(await make())).toEqual(refused('wrong_type'));
  });

  it('refuses an animated WebP', async () => {
    const frames = Buffer.concat([Buffer.alloc(100 * 100 * 3, 10), Buffer.alloc(100 * 100 * 3, 200)]);
    const input = await sharp(frames, { raw: { width: 100, height: 200, channels: 3, pageHeight: 100 } })
      .webp({ delay: [100, 100], loop: 0 })
      .toBuffer();
    expect((await sharp(input).metadata()).pages).toBe(2);

    expect(await processPhoto(input)).toEqual(refused('wrong_type'));
  });

  it('refuses an animated PNG', async () => {
    const still = await flat(20, 20).png().toBuffer();
    const control = Buffer.alloc(8);
    control.writeUInt32BE(2, 0);
    // The signature and IHDR take the first 33 bytes.
    const input = Buffer.concat([still.subarray(0, 33), pngChunk('acTL', control), still.subarray(33)]);

    expect(await processPhoto(input)).toEqual(refused('wrong_type'));
  });

  it.each(['jpeg', 'png', 'webp'] as const)('refuses a cut-off %s as unreadable', async (format) => {
    const whole = await (await halves(600, 400)).toFormat(format).toBuffer();

    for (const part of [0.5, 0.97]) {
      expect(await processPhoto(whole.subarray(0, Math.floor(whole.length * part)))).toEqual(refused('unreadable'));
    }
  });

  it.each([
    ['JPEG', [0xff, 0xd8, 0xff, 0xe0]],
    ['PNG', [...PNG_SIGNATURE]],
    ['WebP', [...Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1')]],
  ])('refuses rubbish that only starts like a %s', async (_name, start) => {
    const input = Buffer.concat([Buffer.from(start), Buffer.from('nothing useful here')]);

    expect(await processPhoto(input)).toEqual(refused('unreadable'));
  });

  it('refuses a pixel bomb from its header alone', async () => {
    const bomb = pngClaiming(50_000, 50_000);
    expect(bomb.length).toBeLessThan(200);

    // Decoding this file would fail as unreadable, so it was not decoded.
    expect(await processPhoto(bomb)).toEqual(refused('too_many_pixels'));
  });

  it('draws the line at 40 million pixels', async () => {
    expect(await processPhoto(pngClaiming(8000, 5001))).toEqual(refused('too_many_pixels'));
    // Allowed by size, then found to hold no picture.
    expect(await processPhoto(pngClaiming(8000, 5000))).toEqual(refused('unreadable'));
  });

  it('refuses a strip too tall to be saved as WebP', async () => {
    const input = await flat(100, 17_000).png().toBuffer();

    expect(await processPhoto(input)).toEqual(refused('too_many_pixels'));
  });
});

describe('one at a time', () => {
  async function finishingOrder(first: typeof processPhoto, second: typeof processPhoto) {
    const slow = await flat(3000, 3000).png().toBuffer();
    const quick = await flat(20, 20).png().toBuffer();
    const finished: string[] = [];
    await Promise.all([
      first(slow).then(() => finished.push('slow')),
      second(quick).then(() => finished.push('quick')),
    ]);
    return finished;
  }

  it('does not start the second picture until the first is finished', async () => {
    expect(await finishingOrder(processPhoto, processPhoto)).toEqual(['slow', 'quick']);
  });

  it('shares the queue between separately loaded copies of the module', async () => {
    vi.resetModules();
    const copy = await import('./process');
    expect(copy.processPhoto).not.toBe(processPhoto);

    expect(await finishingOrder(processPhoto, copy.processPhoto)).toEqual(['slow', 'quick']);
  });

  it('carries on after a failed picture', async () => {
    const whole = await flat(600, 400).jpeg().toBuffer();
    const results = await Promise.all([
      processPhoto(whole.subarray(0, whole.length / 2)),
      processPhoto(pngClaiming(50_000, 50_000)),
      processPhoto(whole),
    ]);

    expect(results.map((result) => result.ok)).toEqual([false, false, true]);
  });

  it('carries on after an unexpected error', async () => {
    const whole = await flat(60, 40).jpeg().toBuffer();
    const broken = vi.spyOn(sharp.prototype as { metadata: () => unknown }, 'metadata').mockImplementationOnce(() => {
      throw new Error('boom');
    });

    const [first, second] = await Promise.all([processPhoto(whole), processPhoto(whole)]);

    expect(broken).toHaveBeenCalled();
    expect(first).toEqual(refused('unreadable'));
    expect(second.ok).toBe(true);
    broken.mockRestore();
  });

  it('keeps the image library to one thread and no cache', () => {
    expect(sharp.concurrency()).toBe(1);
    const cache = sharp.cache();
    expect([cache.memory.max, cache.files.max, cache.items.max]).toEqual([0, 0, 0]);
  });
});
