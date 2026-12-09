// The staff-only photo route: serving recorded photos, and receiving uploads on a developer's
// computer. Runs against the throwaway Postgres (pnpm test:integration).
import { catalogPhotos, catalogPhotoUploads } from '@argiva/db';
import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogFixtures, db } from '../../../test/catalog-fixtures';
import { getAuth } from '../auth/auth';
import { checkAdminAccess, type AccessOutcome } from '../auth/guard';
import { localStorageDriver, signLocalUpload } from '../storage/local';
import type { PhotoStorage } from '../storage';
import { receiveLocalUpload, servePhotoFile, type AccessCheck } from './photo-files';

const f = catalogFixtures('files');
const SECRET = 'local-only-photo-files-test-secret';
const BASE = 'http://localhost:3000';
let folder = '';
let storage: PhotoStorage;

beforeAll(async () => {
  await f.setUp();
  folder = await mkdtemp(join(tmpdir(), 'argiva-photo-files-'));
  storage = localStorageDriver(folder, SECRET);
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
  await f.tearDown();
});

const asking = (outcome: AccessOutcome, setCookie?: string): AccessCheck => {
  const responseHeaders = new Headers(setCookie ? { 'set-cookie': setCookie } : {});
  return vi.fn(() => Promise.resolve({ outcome, responseHeaders }));
};
const allowed = asking('allow');

/** A recorded photo 1200 wide, with its two stored sizes. */
async function storedPhoto() {
  const product = await f.make();
  const keyPrefix = `photos/${product.id}/${randomUUID()}`;
  await db.insert(catalogPhotos).values({ productId: product.id, position: 0, keyPrefix, width: 1200, height: 900, alt: 'x', createdBy: f.owner.id });
  for (const width of [400, 1200]) await storage.write(`${keyPrefix}/${width}.webp`, Buffer.from(`webp-${width}`), 'image/webp');
  return { product, keyPrefix };
}

const get = (key: string, access: AccessCheck = allowed, store: PhotoStorage | null = storage) =>
  servePhotoFile(new Request(`${BASE}/admin/photo-files/${key}`), key, { db, storage: store, access });

describe('servePhotoFile', () => {
  it('serves each stored size of a recorded photo to staff, privately', async () => {
    const { keyPrefix } = await storedPhoto();
    for (const width of [400, 1200]) {
      const response = await get(`${keyPrefix}/${width}.webp`);
      expect(response.status).toBe(200);
      expect(Buffer.from(await response.arrayBuffer()).toString()).toBe(`webp-${width}`);
      expect(response.headers.get('content-type')).toBe('image/webp');
      expect(response.headers.get('cache-control')).toMatch(/^private\b/);
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('location')).toBeNull();
    }
  });

  it('asks for products.view', async () => {
    const { keyPrefix } = await storedPhoto();
    const access = asking('allow');
    await get(`${keyPrefix}/400.webp`, access);
    expect(access).toHaveBeenCalledWith(expect.any(Headers), 'products.view');
  });

  it('passes on the refreshed session cookie', async () => {
    const { keyPrefix } = await storedPhoto();
    const response = await get(`${keyPrefix}/400.webp`, asking('allow', 'better-auth.session_token=abc; Path=/'));
    expect(response.headers.getSetCookie()).toEqual(['better-auth.session_token=abc; Path=/']);
  });

  it('gives a signed-out request nothing, and does not touch storage', async () => {
    const { keyPrefix } = await storedPhoto();
    const read = vi.spyOn(storage, 'read');
    const signedOut: AccessCheck = (headers, action) => checkAdminAccess({ auth: getAuth(), db }, headers, action);
    const response = await get(`${keyPrefix}/400.webp`, signedOut);
    expect(response.status).toBe(401);
    expect(await response.text()).toBe('');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });

  it.each(['enter_code', 'enrol_code', 'change_password', 'forbidden'] as const)('gives nothing when the outcome is %s', async (outcome) => {
    const { keyPrefix } = await storedPhoto();
    const response = await get(`${keyPrefix}/400.webp`, asking(outcome));
    expect([401, 403]).toContain(response.status);
    expect(await response.text()).toBe('');
  });

  it('serves only files of a recorded photo', async () => {
    const { product, keyPrefix } = await storedPhoto();
    const pending = `pending/${randomUUID()}`;
    await storage.write(pending, Buffer.from('original'), 'image/jpeg');
    const stray = `photos/${product.id}/${randomUUID()}/400.webp`;
    await storage.write(stray, Buffer.from('stray'), 'image/webp');
    for (const key of [
      pending,
      stray,
      // A width this photo does not have.
      `${keyPrefix}/2000.webp`,
      `${keyPrefix}/401.webp`,
      `${keyPrefix}/../${keyPrefix.split('/').at(-1)}/400.webp`,
      `${keyPrefix}/400.png`,
      'photos',
    ]) {
      expect((await get(key)).status, key).toBe(404);
    }
  });

  it('serves nothing once the photo is removed, or when storage is off', async () => {
    const { keyPrefix } = await storedPhoto();
    expect((await get(`${keyPrefix}/400.webp`, allowed, null)).status).toBe(404);
    await db.delete(catalogPhotos).where(eq(catalogPhotos.keyPrefix, keyPrefix));
    expect((await get(`${keyPrefix}/400.webp`)).status).toBe(404);
  });

  it('logs a storage failure without the key', async () => {
    const { keyPrefix } = await storedPhoto();
    const failing: PhotoStorage = { ...storage, read: () => Promise.reject(new Error('boom')) };
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await get(`${keyPrefix}/400.webp`, allowed, failing)).status).toBe(404);
    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toContain(keyPrefix);
    logged.mockRestore();
  });
});

describe('receiveLocalUpload', () => {
  /** A pending upload, as requestUpload records it, and its signed link. */
  async function pending(bytes = 8, contentType = 'image/jpeg') {
    const product = await f.make();
    const key = `pending/${randomUUID()}`;
    await db.insert(catalogPhotoUploads).values({
      productId: product.id,
      key,
      contentType,
      bytes,
      createdBy: f.owner.id,
      expiresAt: sql`now() + interval '15 minutes'`,
    });
    return { key, url: `${BASE}${signLocalUpload(key, contentType, bytes, SECRET)}` };
  }

  const put = (
    target: { key: string; url: string },
    body: BodyInit,
    headers: Record<string, string> = { 'content-type': 'image/jpeg' },
    deps: Parameters<typeof receiveLocalUpload>[2] = { db, storage, secret: SECRET },
  ) =>
    receiveLocalUpload(
      new Request(target.url, { method: 'PUT', body, headers, duplex: 'half' } as RequestInit),
      target.key,
      deps,
    );

  it('stores exactly the file the link allows', async () => {
    const target = await pending();
    const response = await put(target, Buffer.from('12345678'));
    expect(response.status).toBe(200);
    expect((await storage.read(target.key, 100)).toString()).toBe('12345678');
  });

  it('refuses an altered or expired link', async () => {
    const target = await pending();
    expect((await put({ ...target, url: target.url.replace('bytes=8', 'bytes=9') }, Buffer.from('123456789'))).status).toBe(403);
    const old = `${BASE}${signLocalUpload(target.key, 'image/jpeg', 8, SECRET, Date.now() - 11 * 60_000)}`;
    expect((await put({ ...target, url: old }, Buffer.from('12345678'))).status).toBe(403);
    expect(await storage.size(target.key)).toBeNull();
  });

  it('refuses another type, a different length, or a body longer than declared', async () => {
    const target = await pending();
    expect((await put(target, Buffer.from('12345678'), { 'content-type': 'image/png' })).status).toBe(415);
    expect((await put(target, Buffer.from('12345678'), { 'content-type': 'image/jpeg', 'content-length': '9' })).status).toBe(400);
    expect((await put(target, Buffer.from('1234567'))).status).toBe(400);
    // Sent in pieces without a length, so only reading it shows it is too long.
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 4;
        controller.enqueue(new Uint8Array(4));
        if (sent > 1_000_000) controller.close();
      },
    });
    expect((await put(target, endless)).status).toBe(413);
    expect(sent).toBeLessThan(100);
    expect(await storage.size(target.key)).toBeNull();
  });

  it('refuses a key that is not a pending upload, or an upload that ran out', async () => {
    const target = await pending();
    const photoKey = `photos/${randomUUID()}/${randomUUID()}/400.webp`;
    const forPhoto = { key: photoKey, url: `${BASE}${signLocalUpload(photoKey, 'image/jpeg', 8, SECRET)}` };
    expect((await put(forPhoto, Buffer.from('12345678'))).status).toBe(404);
    const unknown = `pending/${randomUUID()}`;
    expect((await put({ key: unknown, url: `${BASE}${signLocalUpload(unknown, 'image/jpeg', 8, SECRET)}` }, Buffer.from('12345678'))).status).toBe(404);
    await db.update(catalogPhotoUploads).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(catalogPhotoUploads.key, target.key));
    expect((await put(target, Buffer.from('12345678'))).status).toBe(404);
  });

  it('does not exist unless storage is the local folder on a developer’s computer', async () => {
    const target = await pending();
    expect((await put(target, Buffer.from('12345678'), undefined, null)).status).toBe(404);
  });
});
