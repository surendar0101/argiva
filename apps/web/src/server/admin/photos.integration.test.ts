// Photos of products and pieces: uploads, replacing, ordering, removing and descriptions. Runs
// against the throwaway Postgres (pnpm test:integration), with a local storage folder per run.
import { catalogPhotos, catalogPhotoUploads, catalogProducts, rateLimits, sessions, twoFactors, users } from '@argiva/db';
import { and, asc, eq, isNull, like, sql } from 'drizzle-orm';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogFixtures, db, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import { ACTION_LIMITS } from '../auth/action-limits';
import type { AdminSession, Viewer } from '../auth/guard';
import { MAX_WAITING_PHOTOS } from '../photos/waiting';
import { localStorageDriver } from '../storage/local';
import type { PhotoStorage } from '../storage';
import { MAX_PHOTOS, type PhotoDeps } from './photo-shared';
import { cancelUpload, finishUpload, removeExpiredUploads, requestUpload } from './photo-uploads';
import { removePhoto, reorderPhotos, setPhotoAlt } from './photos';
import { publishProduct } from './publishing';
import { removeSamples } from '../sample-shop';

const f = catalogFixtures('photos');
let folder = '';
let storage: PhotoStorage;
let deps: PhotoDeps;

beforeAll(async () => {
  await f.setUp();
  folder = await mkdtemp(join(tmpdir(), 'argiva-photos-'));
  storage = localStorageDriver(folder, 'local-only-photos-test-secret');
  deps = { db, storage };
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
  await f.tearDown();
});
// Every test may ask for many uploads; the limit itself has its own test.
beforeEach(() => db.delete(rateLimits).where(like(rateLimits.key, 'admin-action:upload:%')));

const signedIn = new Map<string, AdminSession>();
/**
 * The person's session, as the server's own lookup gives it: unexpired, and past the authenticator
 * step (which an Owner or Manager must have set up).
 */
async function as(viewer: Viewer): Promise<AdminSession> {
  const known = signedIn.get(viewer.id);
  if (known) return known;
  if (viewer.role === 'owner' || viewer.role === 'manager') {
    await db.insert(twoFactors).values({ userId: viewer.id, secret: 'x', backupCodes: 'x', verified: true });
  }
  const sessionToken = `photos-${crypto.randomUUID()}`;
  await db.insert(sessions).values({ token: sessionToken, userId: viewer.id, expiresAt: new Date(Date.now() + 3_600_000), mfaVerifiedAt: new Date() });
  const session = { viewer, sessionToken };
  signedIn.set(viewer.id, session);
  return session;
}

const jpeg = (width = 640, height = 480) =>
  sharp({ create: { width, height, channels: 3, background: { r: 196, g: 199, b: 204 } } })
    .jpeg()
    .toBuffer();

const uploadRow = async (id: string) => (await db.select().from(catalogPhotoUploads).where(eq(catalogPhotoUploads.id, id)))[0];
const photoRow = async (id: string) => (await db.select().from(catalogPhotos).where(eq(catalogPhotos.id, id)))[0];
const photosOf = (productId: string, pieceId: string | null = null) =>
  db
    .select()
    .from(catalogPhotos)
    .where(and(eq(catalogPhotos.productId, productId), pieceId ? eq(catalogPhotos.pieceId, pieceId) : isNull(catalogPhotos.pieceId)))
    .orderBy(asc(catalogPhotos.position));
const exists = async (key: string) => (await storage.size(key)) !== null;
const variantKeys = (photo: { keyPrefix: string }, widths = [400, 640]) => widths.map((w) => `${photo.keyPrefix}/${w}.webp`);

type UploadOver = { pieceId?: string; replacesPhotoId?: string; contentType?: string; bytes?: number };

/** Asks for an upload and puts the file where the browser would. */
async function upload(viewer: Viewer, productId: string, over: UploadOver = {}, file?: Buffer, stored?: Buffer) {
  const body = file ?? (await jpeg());
  const asked = ok(await requestUpload(await as(viewer), { productId, contentType: 'image/jpeg', bytes: body.length, ...over }, deps));
  const row = (await uploadRow(asked.uploadId))!;
  await storage.write(row.key, stored ?? body, 'image/jpeg');
  return { ...asked, key: row.key };
}

async function addPhoto(viewer: Viewer, productId: string, over: UploadOver = {}) {
  const { uploadId } = await upload(viewer, productId, over);
  return ok(await finishUpload(await as(viewer), { uploadId }, deps));
}

const product = () => f.make(f.draft({ name: 'Anklet pair' }));
const version = async (id: string) => (await f.product(id)).version;

describe('requestUpload', () => {
  it('records a pending upload and gives a link for exactly that file', async () => {
    const p = await product();
    const asked = ok(await requestUpload(await as(f.editor), { productId: p.id, contentType: 'image/png', bytes: 1234 }, deps));
    const row = (await uploadRow(asked.uploadId))!;
    expect(row).toMatchObject({ productId: p.id, pieceId: null, contentType: 'image/png', bytes: 1234, createdBy: f.editor.id });
    expect(row.key).toMatch(/^pending\/[0-9a-f-]{36}$/);
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + 10 * 60_000);
    expect(asked.url).toContain(`/admin/photo-files/${row.key}?`);
    expect(asked.headers).toEqual({ 'content-type': 'image/png' });
    // Nothing about the product changes until a photo is recorded.
    expect(await version(p.id)).toBe(p.expectedVersion);
  });

  it.each([
    ['image/gif', 100, 'photo_type'],
    ['image/heic', 100, 'photo_type'],
    ['application/pdf', 100, 'photo_type'],
    ['image/jpeg', 10 * 1024 * 1024 + 1, 'photo_too_large'],
    ['image/jpeg', 0, 'invalid_details'],
    ['image/jpeg', 1.5, 'invalid_details'],
  ])('refuses %s of %d bytes before anything is stored', async (contentType, bytes, reason) => {
    const p = await product();
    expect(await requestUpload(await as(f.owner), { productId: p.id, contentType, bytes }, deps)).toMatchObject({ ok: false, reason });
    expect(await db.select().from(catalogPhotoUploads).where(eq(catalogPhotoUploads.productId, p.id))).toEqual([]);
  });

  it('accepts exactly 10 MB', async () => {
    const p = await product();
    ok(await requestUpload(await as(f.owner), { productId: p.id, contentType: 'image/webp', bytes: 10 * 1024 * 1024 }, deps));
  });

  it('says uploading is off when there is no storage', async () => {
    const p = await product();
    const refused = await requestUpload(await as(f.owner), { productId: p.id, contentType: 'image/jpeg', bytes: 10 }, { db, storage: null });
    expect(refused).toMatchObject({ ok: false, reason: 'photos_off' });
  });

  it('refuses unknown products, pieces of other products and photos of other products', async () => {
    const p = await product();
    const other = await f.withSize();
    const piece = await f.addPiece(other.product.id, other.size.id);
    const otherPhoto = await addPhoto(f.owner, other.product.id);
    const ask = async (over: UploadOver & { productId?: string }) =>
      requestUpload(await as(f.owner), { productId: p.id, contentType: 'image/jpeg', bytes: 10, ...over }, deps);
    expect(await ask({ productId: NOWHERE })).toMatchObject({ reason: 'not_found' });
    expect(await ask({ pieceId: piece.id })).toMatchObject({ reason: 'not_found' });
    expect(await ask({ replacesPhotoId: otherPhoto.photoId })).toMatchObject({ reason: 'not_found' });
    expect(await ask({ productId: 'not-an-id' })).toMatchObject({ reason: 'not_found' });
  });

  it('allows 30 requests per person in 10 minutes', async () => {
    const p = await product();
    await db
      .insert(rateLimits)
      .values({ key: `admin-action:upload:${f.manager.id}`, count: ACTION_LIMITS.upload.max, lastRequest: Date.now() + 600_000 });
    const refused = await requestUpload(await as(f.manager), { productId: p.id, contentType: 'image/jpeg', bytes: 10 }, deps);
    expect(refused).toMatchObject({ ok: false, reason: 'too_many_requests' });
    ok(await requestUpload(await as(f.owner), { productId: p.id, contentType: 'image/jpeg', bytes: 10 }, deps));
  });
});

describe('cancelUpload', () => {
  it('gives up the person’s own upload, its file and its place', async () => {
    const p = await product();
    for (let i = 0; i < MAX_PHOTOS - 1; i++) await addPhoto(f.owner, p.id);
    const { uploadId, key } = await upload(f.owner, p.id);
    const another = async () => requestUpload(await as(f.owner), { productId: p.id, contentType: 'image/jpeg', bytes: 10 }, deps);
    const full = await another();
    expect(full).toMatchObject({ ok: false, reason: 'too_many_photos' });
    expect(!full.ok && full.message).toContain('up to 15 minutes');
    const before = await version(p.id);

    ok(await cancelUpload(await as(f.owner), { uploadId }, deps));
    expect(await uploadRow(uploadId)).toBeUndefined();
    expect(await exists(key)).toBe(false);
    expect(await version(p.id)).toBe(before);
    ok(await another());
  });

  it('leaves another person’s upload alone, and refuses a wrong role or an ended session', async () => {
    const p = await product();
    const { uploadId, key } = await upload(f.editor, p.id);
    expect(await cancelUpload(await as(f.owner), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await cancelUpload({ viewer: f.support, sessionToken: 'x' }, { uploadId }, deps)).toMatchObject({ reason: 'forbidden' });
    expect(await cancelUpload({ viewer: f.editor, sessionToken: 'no-such-session' }, { uploadId }, deps)).toMatchObject({
      reason: 'signed_out',
    });
    expect(await cancelUpload(await as(f.editor), { uploadId: 'nonsense' }, deps)).toMatchObject({ reason: 'not_found' });
    expect(await uploadRow(uploadId)).toBeDefined();
    expect(await exists(key)).toBe(true);
  });
});

describe('who may add photos', () => {
  const roles = [
    ['owner', 'draft', true],
    ['manager', 'draft', true],
    ['catalog_editor', 'draft', true],
    ['support', 'draft', false],
    ['owner', 'published', true],
    ['manager', 'published', true],
    ['catalog_editor', 'published', false],
  ] as const;
  const person = (role: (typeof roles)[number][0]) =>
    ({ owner: f.owner, manager: f.manager, catalog_editor: f.editor, support: f.support })[role];

  it.each(roles)('%s on a %s product: allowed %s', async (role, state, allowed) => {
    const p = await product();
    const photo = await addPhoto(f.owner, p.id);
    await f.setState(p.id, state);
    const viewer = person(role);
    const at = await version(p.id);
    const asked = await requestUpload(await as(viewer), { productId: p.id, contentType: 'image/jpeg', bytes: 10 }, deps);
    const reordered = await reorderPhotos(viewer, { productId: p.id, expectedVersion: at, photoIds: [photo.photoId] }, deps);
    const described = await setPhotoAlt(viewer, { photoId: photo.photoId, expectedVersion: at, alt: 'Anklet pair, side view' }, deps);
    if (allowed) {
      expect(asked.ok).toBe(true);
      // Same order: nothing to save, but the person was let in.
      expect(reordered).toMatchObject({ reason: 'nothing_changed' });
      expect(described.ok).toBe(true);
    } else {
      for (const result of [asked, reordered, described]) expect(result).toMatchObject({ ok: false, reason: 'forbidden' });
      expect(await removePhoto(viewer, { photoId: photo.photoId, expectedVersion: at }, deps)).toMatchObject({ reason: 'forbidden' });
    }
  });

  it('refuses every change on an archived product', async () => {
    const p = await product();
    const photo = await addPhoto(f.owner, p.id);
    await f.setState(p.id, 'archived');
    const at = await version(p.id);
    expect(await requestUpload(await as(f.owner), { productId: p.id, contentType: 'image/jpeg', bytes: 10 }, deps)).toMatchObject({
      reason: 'archived',
    });
    expect(await removePhoto(f.owner, { photoId: photo.photoId, expectedVersion: at }, deps)).toMatchObject({ reason: 'archived' });
  });

  it('checks the role in the database, not the one the viewer carries', async () => {
    const p = await product();
    const [person] = await db.insert(users).values({ email: `${f.next()}@example.test`, name: 'Was editor', role: 'support' }).returning();
    const claimed: Viewer = { id: person!.id, name: 'x', email: person!.email, role: 'owner' };
    expect(await requestUpload(await as(claimed), { productId: p.id, contentType: 'image/jpeg', bytes: 10 }, deps)).toMatchObject({
      reason: 'forbidden',
    });
  });
});

describe('finishUpload', () => {
  it('checks, rewrites and records the photo, then removes the original', async () => {
    const p = await product();
    const { uploadId, key } = await upload(f.editor, p.id);
    const done = ok(await finishUpload(await as(f.editor), { uploadId }, deps));
    const photo = (await photoRow(done.photoId))!;
    expect(photo).toMatchObject({ productId: p.id, pieceId: null, position: 0, width: 640, height: 480, alt: 'Anklet pair' });
    expect(photo.keyPrefix).toMatch(new RegExp(`^photos/${p.id}/[0-9a-f-]{36}$`));
    for (const variant of variantKeys(photo)) expect(await exists(variant)).toBe(true);
    const small = await storage.read(`${photo.keyPrefix}/400.webp`, 10_000_000);
    expect((await sharp(small).metadata()).format).toBe('webp');
    expect(await exists(key)).toBe(false);
    expect(await uploadRow(uploadId)).toBeUndefined();
    expect(done.version).toBe(p.expectedVersion + 1);
    expect(await version(p.id)).toBe(done.version);
    expect((await f.audit(p.id)).at(-1)).toMatchObject({
      action: 'photo.added',
      userId: f.editor.id,
      details: { photoId: done.photoId, pieceId: null, position: 0, version: done.version },
    });
  });

  it('puts later photos after the first, and keeps a piece’s photos apart from the product’s', async () => {
    const { product: p, size } = await f.withSize();
    const piece = await f.addPiece(p.id, size.id);
    const first = await addPhoto(f.owner, p.id);
    const second = await addPhoto(f.owner, p.id);
    const ofPiece = await addPhoto(f.owner, p.id, { pieceId: piece.id });
    expect((await photosOf(p.id)).map((row) => [row.id, row.position])).toEqual([
      [first.photoId, 0],
      [second.photoId, 1],
    ]);
    expect(await photosOf(p.id, piece.id)).toMatchObject([{ id: ofPiece.photoId, position: 0, pieceId: piece.id }]);
  });

  it('refuses the unfinished upload of another person, and leaves it alone', async () => {
    const p = await product();
    const { uploadId, key } = await upload(f.editor, p.id);
    expect(await finishUpload(await as(f.manager), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await uploadRow(uploadId)).toBeDefined();
    expect(await exists(key)).toBe(true);
  });

  it('refuses a file bigger than was declared, and removes it', async () => {
    const p = await product();
    const small = await jpeg(64, 64);
    const { uploadId, key } = await upload(f.owner, p.id, {}, small, Buffer.concat([small, Buffer.alloc(500)]));
    expect(await finishUpload(await as(f.owner), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'upload_failed' });
    expect(await exists(key)).toBe(false);
    expect(await uploadRow(uploadId)).toBeUndefined();
    expect(await photosOf(p.id)).toEqual([]);
  });

  it('refuses a stored file over 10 MB without reading it', async () => {
    const p = await product();
    const { uploadId, key } = await upload(f.owner, p.id, {}, await jpeg(64, 64), Buffer.alloc(10 * 1024 * 1024 + 1));
    const read = vi.spyOn(storage, 'read');
    expect(await finishUpload(await as(f.owner), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'photo_too_large' });
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
    expect(await exists(key)).toBe(false);
  });

  it('refuses a file swapped for a bigger one after it was measured, reading no more than declared', async () => {
    const p = await product();
    const small = await jpeg(64, 64);
    const { uploadId, key } = await upload(f.owner, p.id, {}, small, Buffer.concat([small, Buffer.alloc(5_000_000)]));
    const read = vi.spyOn(storage, 'read');
    const swapped: PhotoStorage = { ...storage, size: () => Promise.resolve(small.length) };
    expect(await finishUpload(await as(f.owner), { uploadId }, { db, storage: swapped })).toMatchObject({ ok: false, reason: 'upload_failed' });
    expect(read).toHaveBeenCalledWith(key, small.length);
    read.mockRestore();
    expect(await exists(key)).toBe(false);
  });

  it('refuses when the file never arrived', async () => {
    const p = await product();
    const asked = ok(await requestUpload(await as(f.owner), { productId: p.id, contentType: 'image/jpeg', bytes: 100 }, deps));
    expect(await finishUpload(await as(f.owner), { uploadId: asked.uploadId }, deps)).toMatchObject({ ok: false, reason: 'upload_failed' });
    expect(await uploadRow(asked.uploadId)).toBeUndefined();
  });

  it('refuses a file that is not really a JPEG, PNG or WebP, by its content', async () => {
    const p = await product();
    const text = Buffer.from('%PDF-1.7 not a photo at all');
    const { uploadId, key } = await upload(f.owner, p.id, {}, text);
    expect(await finishUpload(await as(f.owner), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'photo_type' });
    expect(await exists(key)).toBe(false);
  });

  it('logs a damaged photo without its contents', async () => {
    const p = await product();
    const broken = (await jpeg()).subarray(0, 400);
    const { uploadId } = await upload(f.owner, p.id, {}, broken);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await finishUpload(await as(f.owner), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'photo_unreadable' });
    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toContain(broken.toString('latin1', 0, 40));
    logged.mockRestore();
  });

  it('answers busy when too many photos are already waiting, and keeps the upload', async () => {
    const p = await product();
    const { uploadId, key } = await upload(f.owner, p.id);
    const state = globalThis as { argivaPhotosWaiting?: number };
    state.argivaPhotosWaiting = MAX_WAITING_PHOTOS;
    try {
      expect(await finishUpload(await as(f.owner), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'busy' });
    } finally {
      state.argivaPhotosWaiting = 0;
    }
    expect(await exists(key)).toBe(true);
    ok(await finishUpload(await as(f.owner), { uploadId }, deps));
  });

  it('removes what it wrote when storage fails half way, and keeps the upload to try again', async () => {
    const p = await product();
    const { uploadId } = await upload(f.owner, p.id);
    let writes = 0;
    const failing: PhotoStorage = {
      ...storage,
      write: async (key, body, type) => {
        if (++writes === 2) throw new Error('disk full');
        await storage.write(key, body, type);
      },
    };
    const removed = vi.spyOn(failing, 'remove');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await finishUpload(await as(f.owner), { uploadId }, { db, storage: failing })).toMatchObject({ reason: 'unavailable' });
    logged.mockRestore();
    expect(removed.mock.calls.map(([key]) => key).every((key) => key.startsWith(`photos/${p.id}/`))).toBe(true);
    expect(removed).toHaveBeenCalled();
    expect(await uploadRow(uploadId)).toBeDefined();
    ok(await finishUpload(await as(f.owner), { uploadId }, deps));
  });

  it('leaves an expired upload that another request holds, and removes it once released', async () => {
    const p = await product();
    const { uploadId } = await upload(f.owner, p.id);
    await db.update(catalogPhotoUploads).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(catalogPhotoUploads.id, uploadId));
    let release = () => undefined as void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked = () => undefined as void;
    const isLocked = new Promise<void>((resolve) => (locked = resolve));
    // What `finishUpload` does first: it locks the row for the rest of its transaction.
    const holder = db.transaction(async (tx) => {
      await tx.select().from(catalogPhotoUploads).where(eq(catalogPhotoUploads.id, uploadId)).for('update');
      locked();
      await held;
    });
    await isLocked;
    expect(await removeExpiredUploads(deps)).toBe(0);
    expect(await uploadRow(uploadId)).toBeDefined();
    release();
    await holder;
    expect(await removeExpiredUploads(deps)).toBeGreaterThanOrEqual(1);
    expect(await uploadRow(uploadId)).toBeUndefined();
  });

  it('removes the new files when recording the photo throws something unforeseen, then lets it through', async () => {
    const p = await product();
    const { uploadId } = await upload(f.owner, p.id);
    const written: string[] = [];
    const recording: PhotoStorage = {
      ...storage,
      write: async (key, body, type) => {
        written.push(key);
        await storage.write(key, body, type);
      },
    };
    let transactions = 0;
    const flaky = {
      ...db,
      transaction: ((work: never) => {
        // The first look at the upload is fine; recording the photo fails outright.
        if (++transactions === 2) throw new Error('unforeseen');
        return db.transaction(work);
      }),
    } as typeof db;
    // The failure report itself fails, so the error leaves the transaction helper.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {
      throw new Error('unforeseen');
    });
    await expect(finishUpload(await as(f.owner), { uploadId }, { db: flaky, storage: recording })).rejects.toThrow('unforeseen');
    logged.mockRestore();
    expect(written.length).toBeGreaterThan(0);
    for (const key of written) expect(await exists(key)).toBe(false);
    expect(await photosOf(p.id)).toEqual([]);
  });

  it('removes the new files when the upload disappears while the photo is processed', async () => {
    const p = await product();
    const { uploadId } = await upload(f.owner, p.id);
    const sneaky: PhotoStorage = {
      ...storage,
      read: async (key, maxBytes) => {
        const body = await storage.read(key, maxBytes);
        await db.delete(catalogPhotoUploads).where(eq(catalogPhotoUploads.id, uploadId));
        return body;
      },
    };
    const written: string[] = [];
    sneaky.write = async (key, body, type) => {
      written.push(key);
      await storage.write(key, body, type);
    };
    expect(await finishUpload(await as(f.owner), { uploadId }, { db, storage: sneaky })).toMatchObject({ ok: false, reason: 'not_found' });
    expect(written.length).toBeGreaterThan(0);
    for (const key of written) expect(await exists(key)).toBe(false);
    expect(await photosOf(p.id)).toEqual([]);
  });

  describe('review focus 2: an upload started and never finished', () => {
    it('shows no photo, counts towards the 5 until it expires, and is then cleaned up', async () => {
      const p = await product();
      for (let i = 0; i < MAX_PHOTOS - 1; i++) await addPhoto(f.owner, p.id);
      const waiting = await upload(f.owner, p.id);
      expect(await photosOf(p.id)).toHaveLength(MAX_PHOTOS - 1);
      expect(await requestUpload(await as(f.owner), { productId: p.id, contentType: 'image/jpeg', bytes: 10 }, deps)).toMatchObject({
        reason: 'too_many_photos',
      });
      await db
        .update(catalogPhotoUploads)
        .set({ expiresAt: sql`now() - interval '1 second'` })
        .where(eq(catalogPhotoUploads.id, waiting.uploadId));
      expect(await finishUpload(await as(f.owner), { uploadId: waiting.uploadId }, deps)).toMatchObject({ reason: 'upload_expired' });
      const again = await upload(f.owner, p.id);
      expect(await uploadRow(again.uploadId)).toBeDefined();
    });

    it('cleans up at most 20 expired uploads at a time', async () => {
      await db.delete(catalogPhotoUploads);
      const p = await product();
      await db.insert(catalogPhotoUploads).values(
        Array.from({ length: 25 }, () => ({
          productId: p.id,
          key: `pending/${crypto.randomUUID()}`,
          contentType: 'image/jpeg',
          bytes: 10,
          createdBy: f.owner.id,
          expiresAt: sql`now() - interval '1 minute'`,
        })),
      );
      expect(await removeExpiredUploads(deps)).toBe(20);
      expect(await removeExpiredUploads(deps)).toBe(5);
    });

    it('cleans up expired uploads and their files', async () => {
      const p = await product();
      const old = await upload(f.owner, p.id);
      const fresh = await upload(f.owner, p.id);
      await db.update(catalogPhotoUploads).set({ expiresAt: sql`now() - interval '1 minute'` }).where(eq(catalogPhotoUploads.id, old.uploadId));
      expect(await removeExpiredUploads(deps)).toBeGreaterThanOrEqual(1);
      expect(await uploadRow(old.uploadId)).toBeUndefined();
      expect(await exists(old.key)).toBe(false);
      expect(await uploadRow(fresh.uploadId)).toBeDefined();
      expect(await exists(fresh.key)).toBe(true);
    });
  });

  it('review focus 3: two uploads finishing together when 4 photos exist make at most 5', async () => {
    const p = await product();
    for (let i = 0; i < MAX_PHOTOS - 1; i++) await addPhoto(f.owner, p.id);
    const first = await upload(f.owner, p.id);
    // A second upload that was started before the fourth photo was recorded.
    const body = await jpeg();
    const [second] = await db
      .insert(catalogPhotoUploads)
      .values({
        productId: p.id,
        key: `pending/${crypto.randomUUID()}`,
        contentType: 'image/jpeg',
        bytes: body.length,
        createdBy: f.manager.id,
        expiresAt: sql`now() + interval '10 minutes'`,
      })
      .returning();
    await storage.write(second!.key, body, 'image/jpeg');
    const results = await Promise.all([
      finishUpload(await as(f.owner), { uploadId: first.uploadId }, deps),
      finishUpload(await as(f.manager), { uploadId: second!.id }, deps),
    ]);
    expect(results.map((r) => (r.ok ? 'ok' : r.reason)).sort()).toEqual(['ok', 'too_many_photos']);
    const photos = await photosOf(p.id);
    expect(photos).toHaveLength(MAX_PHOTOS);
    expect(photos.map((photo) => photo.position)).toEqual([0, 1, 2, 3, 4]);
    expect(await db.select().from(catalogPhotoUploads).where(eq(catalogPhotoUploads.productId, p.id))).toEqual([]);
    for (const key of [first.key, second!.key]) expect(await exists(key)).toBe(false);
  });

  describe('review focus 5: things change between upload and finish', () => {
    it('refuses after the product is archived, and removes the file', async () => {
      const p = await product();
      const { uploadId, key } = await upload(f.owner, p.id);
      await f.setState(p.id, 'archived');
      expect(await finishUpload(await as(f.owner), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'archived' });
      expect(await exists(key)).toBe(false);
      expect(await uploadRow(uploadId)).toBeUndefined();
    });

    it('refuses an editor after their draft is published, and removes the file', async () => {
      const p = await product();
      const { uploadId, key } = await upload(f.editor, p.id);
      await f.setState(p.id, 'published');
      expect(await finishUpload(await as(f.editor), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'forbidden' });
      expect(await exists(key)).toBe(false);
      expect(await uploadRow(uploadId)).toBeUndefined();
    });

    it('refuses after the person is deactivated, and removes the file', async () => {
      const p = await product();
      const person = await f.addPerson('catalog_editor');
      const { uploadId, key } = await upload(person, p.id);
      await db.update(users).set({ active: false }).where(eq(users.id, person.id));
      expect(await finishUpload(await as(person), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'forbidden' });
      expect(await exists(key)).toBe(false);
      expect(await photosOf(p.id)).toEqual([]);
    });

    it.each([
      ['signed out', (token: string) => db.delete(sessions).where(eq(sessions.token, token))],
      ['run out', (token: string) => db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.token, token))],
      ['not past the authenticator step', (token: string) => db.update(sessions).set({ mfaVerifiedAt: null }).where(eq(sessions.token, token))],
    ])('refuses after the session is %s, and removes the file', async (_how, end) => {
      const p = await product();
      const person = await f.addPerson('manager');
      const session = await as(person);
      const { uploadId, key } = await upload(person, p.id);
      await end(session.sessionToken);
      expect(await finishUpload(session, { uploadId }, deps)).toMatchObject({ ok: false, reason: 'signed_out' });
      expect(await exists(key)).toBe(false);
      expect(await uploadRow(uploadId)).toBeUndefined();
      expect(await photosOf(p.id)).toEqual([]);
    });

    it('refuses a session that is not the person’s own', async () => {
      const p = await product();
      const { uploadId, key } = await upload(f.editor, p.id);
      const borrowed = { viewer: f.editor, sessionToken: (await as(f.manager)).sessionToken };
      expect(await finishUpload(borrowed, { uploadId }, deps)).toMatchObject({ ok: false, reason: 'signed_out' });
      expect(await exists(key)).toBe(false);
    });

    it('refuses to start an upload without a live session', async () => {
      const p = await product();
      const ask = (sessionToken: string) =>
        requestUpload({ viewer: f.editor, sessionToken }, { productId: p.id, contentType: 'image/jpeg', bytes: 10 }, deps);
      expect(await ask('no-such-session')).toMatchObject({ ok: false, reason: 'signed_out' });
      expect(await db.select().from(catalogPhotoUploads).where(eq(catalogPhotoUploads.productId, p.id))).toEqual([]);
    });

    it('refuses once the product has 5 photos, and removes the file', async () => {
      const p = await product();
      const { uploadId, key } = await upload(f.owner, p.id);
      for (let i = 0; i < MAX_PHOTOS - 1; i++) await addPhoto(f.owner, p.id);
      // The fifth arrives from a replacement-free upload of someone else first.
      await db.insert(catalogPhotos).values({
        productId: p.id,
        position: 4,
        keyPrefix: `photos/${p.id}/${crypto.randomUUID()}`,
        width: 10,
        height: 10,
        alt: 'x',
        createdBy: f.owner.id,
      });
      expect(await finishUpload(await as(f.owner), { uploadId }, deps)).toMatchObject({ ok: false, reason: 'too_many_photos' });
      expect(await exists(key)).toBe(false);
    });
  });
});

describe('replacing a photo', () => {
  it('keeps its place and description, does not count towards the 5, and removes the old files after', async () => {
    const p = await product();
    const photos = [];
    for (let i = 0; i < MAX_PHOTOS; i++) photos.push(await addPhoto(f.owner, p.id));
    const target = photos[2]!;
    const at = await version(p.id);
    ok(await setPhotoAlt(f.owner, { photoId: target.photoId, expectedVersion: at, alt: 'Close-up of the clasp' }, deps));
    const before = (await photoRow(target.photoId))!;
    const { uploadId } = await upload(f.owner, p.id, { replacesPhotoId: target.photoId }, await jpeg(300, 200));
    const done = ok(await finishUpload(await as(f.owner), { uploadId }, deps));
    expect(done.photoId).toBe(target.photoId);
    const after = (await photoRow(target.photoId))!;
    expect(after).toMatchObject({ position: 2, alt: 'Close-up of the clasp', width: 300, height: 200 });
    expect(after.keyPrefix).not.toBe(before.keyPrefix);
    for (const old of variantKeys(before)) expect(await exists(old)).toBe(false);
    expect(await exists(`${after.keyPrefix}/300.webp`)).toBe(true);
    expect(await photosOf(p.id)).toHaveLength(MAX_PHOTOS);
    expect((await f.audit(p.id)).at(-1)).toMatchObject({ action: 'photo.replaced', details: { photoId: target.photoId } });
  });

  it('clears the sample mark: it can be published in production, and the sample-shop leaves the product alone', async () => {
    const draft = f.draft({ tracking: 'count', description: 'A plain band.', careInstructions: 'Keep dry.', code: 'SAMPLE-7001' });
    const { product: p } = await f.withSize(draft, priceColumns);
    const photo = await addPhoto(f.owner, p.id);
    await db.update(catalogPhotos).set({ sample: true }).where(eq(catalogPhotos.id, photo.photoId));
    const target = { id: p.id, expectedVersion: await version(p.id) };
    expect(await publishProduct(f.owner, target, { db, production: true })).toMatchObject({ ok: false, reason: 'sample_photo' });

    const { uploadId } = await upload(f.owner, p.id, { replacesPhotoId: photo.photoId });
    ok(await finishUpload(await as(f.owner), { uploadId }, deps));
    expect((await photoRow(photo.photoId))!.sample).toBe(false);

    const result = await removeSamples({ db, storage, appEnv: 'local' });
    expect(result.skipped).toContain('SAMPLE-7001');
    expect((await db.select().from(catalogProducts).where(eq(catalogProducts.id, p.id))).length).toBe(1);
    expect(await publishProduct(f.owner, { id: p.id, expectedVersion: await version(p.id) }, { db, production: true })).toMatchObject({ ok: true });
  });

  it('must replace a photo of the same piece', async () => {
    const { product: p, size } = await f.withSize();
    const piece = await f.addPiece(p.id, size.id);
    const own = await addPhoto(f.owner, p.id);
    const ofPiece = await addPhoto(f.owner, p.id, { pieceId: piece.id });
    const ask = async (over: UploadOver) => requestUpload(await as(f.owner), { productId: p.id, contentType: 'image/jpeg', bytes: 10, ...over }, deps);
    expect(await ask({ pieceId: piece.id, replacesPhotoId: own.photoId })).toMatchObject({ reason: 'not_found' });
    expect(await ask({ replacesPhotoId: ofPiece.photoId })).toMatchObject({ reason: 'not_found' });
    ok(await ask({ pieceId: piece.id, replacesPhotoId: ofPiece.photoId }));
  });

  it('is dropped, with its file, when the photo it replaces is removed first', async () => {
    const p = await product();
    const photo = await addPhoto(f.owner, p.id);
    const waiting = await upload(f.owner, p.id, { replacesPhotoId: photo.photoId });
    ok(await removePhoto(f.owner, { photoId: photo.photoId, expectedVersion: await version(p.id) }, deps));
    expect(await uploadRow(waiting.uploadId)).toBeUndefined();
    expect(await exists(waiting.key)).toBe(false);
    expect(await finishUpload(await as(f.owner), { uploadId: waiting.uploadId }, deps)).toMatchObject({ reason: 'not_found' });
  });
});

describe('reorderPhotos', () => {
  it('puts the photos in the order given, the first being the main one', async () => {
    const p = await product();
    const [a, b, c] = [await addPhoto(f.owner, p.id), await addPhoto(f.owner, p.id), await addPhoto(f.owner, p.id)];
    const at = await version(p.id);
    const done = ok(await reorderPhotos(f.editor, { productId: p.id, expectedVersion: at, photoIds: [c.photoId, a.photoId, b.photoId] }, deps));
    expect(done.version).toBe(at + 1);
    expect((await photosOf(p.id)).map((photo) => photo.id)).toEqual([c.photoId, a.photoId, b.photoId]);
    expect((await f.audit(p.id)).at(-1)).toMatchObject({ action: 'photo.reordered', userId: f.editor.id });
  });

  it('refuses an old version, a list that is not exactly the photos, and another piece’s photos', async () => {
    const { product: p, size } = await f.withSize();
    const piece = await f.addPiece(p.id, size.id);
    const [a, b] = [await addPhoto(f.owner, p.id), await addPhoto(f.owner, p.id)];
    const ofPiece = await addPhoto(f.owner, p.id, { pieceId: piece.id });
    const at = await version(p.id);
    const order = (photoIds: string[], expectedVersion = at, pieceId?: string) =>
      reorderPhotos(f.owner, { productId: p.id, expectedVersion, photoIds, ...(pieceId ? { pieceId } : {}) }, deps);
    expect(await order([b.photoId, a.photoId], at - 1)).toMatchObject({ reason: 'stale' });
    expect(await order([b.photoId])).toMatchObject({ reason: 'stale' });
    expect(await order([b.photoId, a.photoId, a.photoId])).toMatchObject({ reason: 'stale' });
    expect(await order([b.photoId, ofPiece.photoId])).toMatchObject({ reason: 'stale' });
    expect(await order([ofPiece.photoId], at, piece.id)).toMatchObject({ reason: 'nothing_changed' });
    expect(await order(['x', a.photoId])).toMatchObject({ reason: 'invalid_details' });
  });
});

describe('removePhoto', () => {
  it('removes the photo and its files, and closes the gap', async () => {
    const p = await product();
    const [a, b, c] = [await addPhoto(f.owner, p.id), await addPhoto(f.owner, p.id), await addPhoto(f.owner, p.id)];
    const gone = (await photoRow(b.photoId))!;
    const at = await version(p.id);
    const done = ok(await removePhoto(f.editor, { photoId: b.photoId, expectedVersion: at }, deps));
    expect(done.version).toBe(at + 1);
    expect((await photosOf(p.id)).map((photo) => [photo.id, photo.position])).toEqual([
      [a.photoId, 0],
      [c.photoId, 1],
    ]);
    for (const key of variantKeys(gone)) expect(await exists(key)).toBe(false);
    expect((await f.audit(p.id)).at(-1)).toMatchObject({ action: 'photo.removed', details: { photoId: b.photoId } });
  });

  it('refuses an old version', async () => {
    const p = await product();
    const photo = await addPhoto(f.owner, p.id);
    expect(await removePhoto(f.owner, { photoId: photo.photoId, expectedVersion: p.expectedVersion }, deps)).toMatchObject({
      reason: 'stale',
    });
  });

  it('logs a storage failure and still removes the photo', async () => {
    const p = await product();
    const photo = await addPhoto(f.owner, p.id);
    const failing: PhotoStorage = { ...storage, remove: () => Promise.reject(new Error('storage not reached')) };
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    ok(await removePhoto(f.owner, { photoId: photo.photoId, expectedVersion: await version(p.id) }, { db, storage: failing }));
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
    expect(await photoRow(photo.photoId)).toBeUndefined();
  });
});

describe('setPhotoAlt', () => {
  it('saves a description for screen readers', async () => {
    const p = await product();
    const photo = await addPhoto(f.owner, p.id);
    const at = await version(p.id);
    const done = ok(await setPhotoAlt(f.editor, { photoId: photo.photoId, expectedVersion: at, alt: '  Anklet pair on a wrist  ' }, deps));
    expect(done.version).toBe(at + 1);
    expect((await photoRow(photo.photoId))!.alt).toBe('Anklet pair on a wrist');
    expect(await setPhotoAlt(f.editor, { photoId: photo.photoId, expectedVersion: at, alt: 'Again' }, deps)).toMatchObject({
      reason: 'stale',
    });
  });

  it.each([[''], ['   '], ['x'.repeat(201)], ['line\u0000break']])('refuses %j', async (alt) => {
    const p = await product();
    const photo = await addPhoto(f.owner, p.id);
    expect(await setPhotoAlt(f.owner, { photoId: photo.photoId, expectedVersion: await version(p.id), alt }, deps)).toMatchObject({
      reason: 'invalid_alt',
    });
  });
});

describe('photos of a published product', () => {
  const live = async () => {
    const p = await product();
    const photo = await addPhoto(f.owner, p.id);
    await f.setState(p.id, 'published');
    return { p, photo };
  };

  it.each(['owner', 'manager'] as const)('keeps the last product photo: %s', async (role) => {
    const { p, photo } = await live();
    const before = (await photoRow(photo.photoId))!;
    const refused = await removePhoto(f[role], { photoId: photo.photoId, expectedVersion: await version(p.id) }, deps);
    expect(refused).toMatchObject({ ok: false, reason: 'needed_while_published' });
    expect((refused as { message: string }).message).toMatch(/product photo.*Unpublish it first/);
    expect(await photosOf(p.id)).toHaveLength(1);
    for (const key of variantKeys(before)) expect(await exists(key)).toBe(true);
  });

  it('does not count a photo of a piece, which can itself be removed', async () => {
    const { product: p, size } = await f.withSize();
    const piece = await f.addPiece(p.id, size.id);
    const own = await addPhoto(f.owner, p.id);
    const ofPiece = await addPhoto(f.owner, p.id, { pieceId: piece.id });
    await f.setState(p.id, 'published');
    expect(await removePhoto(f.owner, { photoId: own.photoId, expectedVersion: await version(p.id) }, deps)).toMatchObject({
      reason: 'needed_while_published',
    });
    ok(await removePhoto(f.owner, { photoId: ofPiece.photoId, expectedVersion: await version(p.id) }, deps));
  });

  it('removes one of two, and replaces the only one', async () => {
    const { p, photo } = await live();
    const second = await addPhoto(f.owner, p.id);
    ok(await removePhoto(f.manager, { photoId: second.photoId, expectedVersion: await version(p.id) }, deps));
    const replaced = await addPhoto(f.manager, p.id, { replacesPhotoId: photo.photoId });
    expect(replaced.photoId).toBe(photo.photoId);
    expect(await photosOf(p.id)).toHaveLength(1);
  });
});
