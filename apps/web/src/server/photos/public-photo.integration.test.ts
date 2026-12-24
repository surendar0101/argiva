// The public photo route: photos of published products only, and one kind of 404 for everything else.
// Runs against the throwaway Postgres (pnpm test:integration).
import { catalogPhotos, categories } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogFixtures, db } from '../../../test/catalog-fixtures';
import { shopPhoto } from '../../lib/shop-photos';
import { localStorageDriver } from '../storage/local';
import type { PhotoStorage } from '../storage';
import { publicPhotoKey, servePublicPhoto } from './public-photo';

const f = catalogFixtures('public-photo');
const SECRET = 'local-only-public-photo-test-secret';
let folder = '';
let storage: PhotoStorage;

beforeAll(async () => {
  await f.setUp();
  folder = await mkdtemp(join(tmpdir(), 'argiva-public-photo-'));
  storage = localStorageDriver(folder, SECRET);
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
  await f.tearDown();
});

/** A recorded photo 1200 wide with its two stored sizes, on a product in the given state. */
async function photoOf(state: 'draft' | 'published' | 'archived', over: { sample?: boolean; pieceId?: string | null; write?: boolean } = {}) {
  const product = await f.make();
  await f.setState(product.id, state);
  const keyPrefix = `photos/${product.id}/${randomUUID()}`;
  await db.insert(catalogPhotos).values({
    productId: product.id,
    pieceId: over.pieceId ?? null,
    position: 0,
    keyPrefix,
    width: 1200,
    height: 900,
    alt: 'x',
    sample: over.sample ?? false,
    createdBy: f.owner.id,
  });
  if (over.write !== false) {
    for (const width of [400, 1200]) await storage.write(`${keyPrefix}/${width}.webp`, Buffer.from(`webp-${width}`), 'image/webp');
  }
  return { product, keyPrefix };
}

const get = (key: string, production = false, store: PhotoStorage | null = storage) => servePublicPhoto(key, { db, storage: store, production });

async function expectNotFound(response: Response) {
  expect(response.status).toBe(404);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.getSetCookie()).toEqual([]);
  expect(await response.text()).toBe('');
}

describe('servePublicPhoto', () => {
  it('serves each recorded width of a published product to anyone, with no cookies', async () => {
    const { keyPrefix } = await photoOf('published');
    for (const width of [400, 1200]) {
      const response = await get(`${keyPrefix}/${width}.webp`);
      expect(response.status).toBe(200);
      expect(Buffer.from(await response.arrayBuffer()).toString()).toBe(`webp-${width}`);
      expect(response.headers.get('content-type')).toBe('image/webp');
      // Only the shopper's own browser may keep it: a shared cache would still have it once unpublished (A16).
      expect(response.headers.get('cache-control')).toBe('private, max-age=3600');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.getSetCookie()).toEqual([]);
    }
  });

  it('serves a piece photo on the same rule', async () => {
    const { product } = await f.withSize(f.draft());
    const piece = await f.addPiece(product.id, (await f.sizes(product.id))[0]!.id);
    await f.setState(product.id, 'published');
    const keyPrefix = `photos/${product.id}/${randomUUID()}`;
    await db.insert(catalogPhotos).values({ productId: product.id, pieceId: piece.id, position: 0, keyPrefix, width: 1200, height: 900, alt: 'x', createdBy: f.owner.id });
    await storage.write(`${keyPrefix}/400.webp`, Buffer.from('p'), 'image/webp');
    expect((await get(`${keyPrefix}/400.webp`)).status).toBe(200);
    await f.setState(product.id, 'draft');
    await expectNotFound(await get(`${keyPrefix}/400.webp`));
  });

  it.each(['draft', 'archived'] as const)('answers 404 for a %s product, with the file in storage', async (state) => {
    const { keyPrefix } = await photoOf(state);
    await expectNotFound(await get(`${keyPrefix}/400.webp`));
  });

  it('answers 404 once a published product is unpublished', async () => {
    const { product, keyPrefix } = await photoOf('published');
    expect((await get(`${keyPrefix}/400.webp`)).status).toBe(200);
    await f.setState(product.id, 'draft');
    await expectNotFound(await get(`${keyPrefix}/400.webp`));
  });

  it('answers 404 when the shop category is inactive, and serves again when it is active', async () => {
    const { keyPrefix } = await photoOf('published');
    await db.update(categories).set({ isActive: false }).where(eq(categories.id, f.categoryId));
    try {
      await expectNotFound(await get(`${keyPrefix}/400.webp`));
    } finally {
      await db.update(categories).set({ isActive: true }).where(eq(categories.id, f.categoryId));
    }
    expect((await get(`${keyPrefix}/400.webp`)).status).toBe(200);
  });

  it('answers 404 for a width that was not stored, a malformed key, an unknown photo and a missing file', async () => {
    const { product, keyPrefix } = await photoOf('published');
    const missing = await photoOf('published', { write: false });
    const stray = `photos/${product.id}/${randomUUID()}/400.webp`;
    await storage.write(stray, Buffer.from('stray'), 'image/webp');
    for (const key of [
      `${keyPrefix}/2000.webp`,
      `${keyPrefix}/401.webp`,
      `${keyPrefix}/400.png`,
      `${keyPrefix}/../400.webp`,
      `${keyPrefix}/400.webp/`,
      `/${keyPrefix}/400.webp`,
      `pending/${randomUUID()}`,
      stray,
      `${missing.keyPrefix}/400.webp`,
      'photos',
      '',
    ]) {
      await expectNotFound(await get(key));
    }
  });

  it('answers 404 when storage is off', async () => {
    const { keyPrefix } = await photoOf('published');
    await expectNotFound(await get(`${keyPrefix}/400.webp`, false, null));
  });

  it('looks the same whatever the reason', async () => {
    const draft = await photoOf('draft');
    const unknown = `photos/${randomUUID()}/${randomUUID()}/400.webp`;
    const a = await get(`${draft.keyPrefix}/400.webp`);
    const b = await get(unknown);
    const c = await get('nonsense');
    const shape = (r: Response) => [r.status, [...r.headers].sort().join('|')];
    expect(shape(a)).toEqual(shape(b));
    expect(shape(b)).toEqual(shape(c));
  });

  it('checks the database before storage', async () => {
    const { keyPrefix } = await photoOf('draft');
    const read = vi.spyOn(storage, 'read');
    await get(`${keyPrefix}/400.webp`);
    await get('nonsense');
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });

  it('serves a sample photo normally and answers 404 for it in production', async () => {
    const { keyPrefix } = await photoOf('published', { sample: true });
    expect((await get(`${keyPrefix}/400.webp`, false)).status).toBe(200);
    await expectNotFound(await get(`${keyPrefix}/400.webp`, true));
    const real = await photoOf('published');
    expect((await get(`${real.keyPrefix}/400.webp`, true)).status).toBe(200);
  });

  it('agrees with shopPhoto: every address it lists is served', async () => {
    const { keyPrefix } = await photoOf('published');
    const photo = shopPhoto({ keyPrefix, width: 1200, height: 900, alt: 'x', sample: false });
    const addresses = [photo.src, ...photo.srcSet.split(', ').map((entry) => entry.split(' ')[0]!)];
    expect(addresses.length).toBeGreaterThan(1);
    for (const address of addresses) {
      expect(address.startsWith('/photos/')).toBe(true);
      // The route's segments are what follows /photos/.
      const segments = address.split('/').slice(2);
      const response = await get(publicPhotoKey(segments));
      expect(response.status, address).toBe(200);
    }
  });
});
