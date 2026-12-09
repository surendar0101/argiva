import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { lstat, mkdir, open, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  assertKey,
  assertLimit,
  assertUpload,
  isStorageKey,
  StorageError,
  StorageTooLarge,
  UPLOAD_LINK_SECONDS,
  type PhotoStorage,
} from './shared';

const CHUNK = 64 * 1024;

/** The staff-only route that receives local uploads. */
const UPLOAD_PATH = '/admin/photo-files';

/** Prefixed so this use of AUTH_SECRET can never produce a signature meant for anything else. */
function signature(key: string, contentType: string, bytes: string, expires: string, secret: string): string {
  const message = JSON.stringify(['argiva.local-upload.v1', 'PUT', key, contentType, bytes, expires]);
  return createHmac('sha256', secret).update(message).digest('base64url');
}

/** A same-origin link allowing one key, type and length to be `PUT` for ten minutes. */
export function signLocalUpload(
  key: string,
  contentType: string,
  bytes: number,
  secret: string,
  now: number = Date.now(),
): string {
  assertUpload(key, contentType, bytes);
  const expires = String(Math.floor(now / 1000) + UPLOAD_LINK_SECONDS);
  const query = new URLSearchParams({
    type: contentType,
    bytes: String(bytes),
    expires,
    signature: signature(key, contentType, String(bytes), expires, secret),
  });
  return `${UPLOAD_PATH}/${key}?${query}`;
}

/**
 * What the link allows, or `null` if it is altered, expired or for another key. The caller must
 * still check that the request is a `PUT` with this content type and exactly this many bytes.
 */
export function verifyLocalUpload(
  key: string,
  query: URLSearchParams,
  secret: string,
  now: number = Date.now(),
): { contentType: string; bytes: number } | null {
  const contentType = query.get('type');
  const bytes = query.get('bytes');
  const expires = query.get('expires');
  const given = query.get('signature');
  if (!isStorageKey(key) || !contentType || !bytes || !expires || !given) return null;
  const expected = Buffer.from(signature(key, contentType, bytes, expires, secret));
  const received = Buffer.from(given);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
  if (now >= Number(expires) * 1000) return null;
  return { contentType, bytes: Number(bytes) };
}

const errorCode = (error: unknown) => (error as NodeJS.ErrnoException).code ?? 'unknown';

async function statOrNull(path: string): Promise<Stats | null> {
  try {
    return await lstat(path);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return null;
    throw error;
  }
}

/**
 * The file for a key, one folder at a time so that no link inside the storage folder is followed.
 * The storage folder itself is as configured and may be a link.
 */
async function locate(operation: string, root: string, key: string, makeFolders = false) {
  assertKey(operation, key);
  if (makeFolders) await mkdir(root, { recursive: true });
  const segments = key.split('/');
  let path = root;
  let stats: Stats | null = null;
  for (const [index, segment] of segments.entries()) {
    path = join(path, segment);
    const isFile = index === segments.length - 1;
    stats = await statOrNull(path);
    if (!stats && makeFolders && !isFile) {
      await mkdir(path).catch((error: unknown) => {
        if (errorCode(error) !== 'EEXIST') throw error;
      });
      stats = await lstat(path);
    }
    if (!stats) return { path: join(root, ...segments), stats: null };
    if (isFile ? !stats.isFile() : !stats.isDirectory()) throw new StorageError(operation, 'unsafe path');
  }
  return { path, stats };
}

/** Errors from the file system name full paths, so only their code is passed on. */
async function guarded<T>(operation: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw error instanceof StorageError ? error : new StorageError(operation, errorCode(error));
  }
}

/** For a developer's computer only: `photoStorage()` never uses it online. */
export function localStorageDriver(localDir: string, secret: string): PhotoStorage {
  const root = resolve(localDir);
  return {
    // `then` so that a refusal rejects rather than throws, as with the other operations.
    createUpload: (key, contentType, bytes) =>
      Promise.resolve().then(() => ({
        url: signLocalUpload(key, contentType, bytes, secret),
        headers: { 'content-type': contentType },
      })),
    size: (key) => guarded('size', async () => (await locate('size', root, key)).stats?.size ?? null),
    read: (key, maxBytes) =>
      guarded('read', async () => {
        assertLimit(maxBytes);
        const { path } = await locate('read', root, key);
        const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
          // At most one byte past the limit is read, whatever the file's size is now.
          const chunks: Buffer[] = [];
          let total = 0;
          for (;;) {
            const chunk = Buffer.alloc(Math.min(CHUNK, maxBytes + 1 - total));
            const { bytesRead } = await file.read(chunk, 0, chunk.length, null);
            if (bytesRead === 0) break;
            total += bytesRead;
            if (total > maxBytes) throw new StorageTooLarge();
            chunks.push(chunk.subarray(0, bytesRead));
          }
          return Buffer.concat(chunks, total);
        } finally {
          await file.close();
        }
      }),
    write: (key, body) =>
      guarded('write', async () => {
        const { path } = await locate('write', root, key, true);
        // Written beside the target and renamed, so a half-written file is never seen.
        const temporary = join(dirname(path), `.tmp-${randomUUID()}`);
        try {
          await writeFile(temporary, body, { flag: 'wx' });
          await rename(temporary, path);
        } finally {
          await rm(temporary, { force: true });
        }
      }),
    remove: (key) =>
      guarded('remove', async () => {
        const { path, stats } = await locate('remove', root, key);
        if (stats) await rm(path, { force: true });
      }),
  };
}
