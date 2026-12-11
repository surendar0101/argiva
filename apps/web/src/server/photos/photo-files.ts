// What the staff-only photo route does: serve the stored sizes of recorded photos to signed-in staff,
// and, on a developer's computer only, receive the browser's upload into the local folder.
import { getConfig, requireAuthConfig } from '@argiva/config';
import { catalogPhotos, catalogPhotoUploads, getDb } from '@argiva/db';
import type { AdminAction } from '@argiva/domain';
import { and, eq, gt, sql } from 'drizzle-orm';
import { logPhotoProblem } from '../admin/photo-shared';
import { getAuth } from '../auth/auth';
import { checkAdminAccess, type AccessOutcome } from '../auth/guard';
import { isStorageKey, photoStorage, verifyLocalUpload, type PhotoStorage } from '../storage';
import { MAX_PHOTO_BYTES, variantWidths } from './process';

type Database = ReturnType<typeof getDb>;

/** The same check as the admin pages, the authenticator step included. */
export type AccessCheck = (
  headers: Headers,
  action: AdminAction,
) => Promise<{ outcome: AccessOutcome; responseHeaders: Headers }>;

export interface DeliveryDeps {
  db: Database;
  storage: PhotoStorage | null;
  access: AccessCheck;
}

export const deliveryDeps = (): DeliveryDeps => ({
  db: getDb(),
  storage: photoStorage(),
  access: (headers, action) => checkAdminAccess({ auth: getAuth(), db: getDb() }, headers, action),
});

/** Every reply says what it is, and a refusal is never kept by the browser. */
function reply(status: number, extra: Record<string, string> = {}, body: BodyInit | null = null, cookies: string[] = []) {
  const headers = new Headers({ 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...extra });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(body, { status, headers });
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const VARIANT = new RegExp(`^(photos/${UUID}/${UUID})/([1-9][0-9]{0,4})\\.webp$`);

/**
 * One stored size of a recorded photo, for signed-in staff only. Only the server's own copy is
 * served: never a redirect to the storage, which is not public.
 */
export async function servePhotoFile(request: Request, key: string, deps: DeliveryDeps = deliveryDeps()): Promise<Response> {
  const access = await deps.access(request.headers, 'products.view');
  const cookies = access.responseHeaders.getSetCookie();
  if (access.outcome !== 'allow') return reply(access.outcome === 'sign_in' ? 401 : 403, {}, null, cookies);

  const match = VARIANT.exec(key);
  if (!match || !isStorageKey(key) || !deps.storage) return reply(404, {}, null, cookies);
  const [, keyPrefix, width] = match;
  const [photo] = await deps.db
    .select({ width: catalogPhotos.width })
    .from(catalogPhotos)
    .where(eq(catalogPhotos.keyPrefix, keyPrefix!));
  if (!photo || !variantWidths(photo.width).includes(Number(width))) return reply(404, {}, null, cookies);

  let body: Buffer;
  try {
    // A stored size is far smaller than an upload may be; this only bounds memory.
    body = await deps.storage.read(key, MAX_PHOTO_BYTES);
  } catch (error) {
    logPhotoProblem('a stored photo could not be read', error);
    return reply(404, {}, null, cookies);
  }
  // Each upload gets new names, so a file never changes; private keeps it out of shared caches.
  const headers = { 'content-type': 'image/webp', 'content-length': String(body.length), 'cache-control': 'private, max-age=3600' };
  return reply(200, headers, new Uint8Array(body), cookies);
}

export interface LocalUploadDeps {
  db: Database;
  storage: PhotoStorage | null;
  secret: string;
}

/** Null unless photos are kept in the local folder on a developer's computer. */
export function localUploadDeps(): LocalUploadDeps | null {
  const config = getConfig();
  if (config.storage.driver !== 'local' || config.appEnv !== 'local') return null;
  return { db: getDb(), storage: photoStorage(config), secret: requireAuthConfig(config).secret };
}

/** Reads the body, refusing it as soon as it is longer than allowed. Null when it is longer. */
async function readExactly(request: Request, limit: number): Promise<Buffer | null> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, total);
}

/**
 * The local stand-in for R2's signed `PUT`: the signed link allows one key, type and length, and the
 * upload must still be waiting. Nothing longer than declared (at most 10 MB) is ever held.
 */
export async function receiveLocalUpload(
  request: Request,
  key: string,
  deps: LocalUploadDeps | null = localUploadDeps(),
): Promise<Response> {
  if (!deps?.storage || !key.startsWith('pending/') || !isStorageKey(key)) return reply(404);
  const allowed = verifyLocalUpload(key, new URL(request.url).searchParams, deps.secret);
  if (!allowed) return reply(403);
  const { contentType, bytes } = allowed;
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX_PHOTO_BYTES) return reply(413);
  if (request.headers.get('content-type') !== contentType) return reply(415);
  const length = request.headers.get('content-length');
  if (length !== null && length !== String(bytes)) return reply(400);

  const [upload] = await deps.db
    .select({ id: catalogPhotoUploads.id })
    .from(catalogPhotoUploads)
    .where(
      and(
        eq(catalogPhotoUploads.key, key),
        eq(catalogPhotoUploads.contentType, contentType),
        eq(catalogPhotoUploads.bytes, bytes),
        gt(catalogPhotoUploads.expiresAt, sql`now()`),
      ),
    );
  if (!upload) return reply(404);

  const body = await readExactly(request, bytes);
  if (!body) return reply(413);
  if (body.length !== bytes) return reply(400);
  try {
    await deps.storage.write(key, body, contentType);
  } catch (error) {
    logPhotoProblem('an upload could not be stored', error);
    return reply(500);
  }
  return reply(200);
}
