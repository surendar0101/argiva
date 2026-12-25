import { catalogPhotos, catalogPhotoUploads, type CatalogPhotoUpload } from '@argiva/db';
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import { MAX_ALT_LENGTH } from '../../lib/photo-files';
import { PHOTOS_BUSY } from '../../lib/refusal-messages';
import { allowActionFor } from '../auth/action-limits';
import type { AdminSession } from '../auth/guard';
import { MAX_PHOTO_BYTES, processPhoto, type ProcessedPhoto } from '../photos/process';
import { enterPhotoQueue, leavePhotoQueue } from '../photos/waiting';
import { StorageTooLarge, type PhotoStorage } from '../storage';
import { recordAudit, type AuditTransaction } from './audit';
import { requireLiveSession } from './live-session';
import {
  checkPiece,
  editableProduct,
  filesOf,
  findPhoto,
  logPhotoProblem,
  MAX_PHOTOS,
  PHOTO_TYPES,
  photoCount,
  photoDeps,
  placesTaken,
  removeFiles,
  UPLOAD_MINUTES,
  variantKey,
  type PhotoDeps,
} from './photo-shared';
import {
  inTransaction,
  isId,
  mayAttempt,
  refuse,
  Refused,
  requireActor,
  stop,
  takePricingLock,
  type PricingRefusal,
  type PricingRefusalReason,
  type PricingResult,
} from './pricing-shared';
import { bumpProduct } from './product-writes';

/**
 * Uploading a photo: the browser asks for a link (`requestUpload`), puts the original file straight
 * into storage, and then asks for it to be finished (`finishUpload`). Finishing checks everything
 * again, checks the stored size, rewrites the picture without its hidden data, stores the new files,
 * and only then records the photo. The original is always removed: after it is recorded, or when
 * the upload is refused for good, or given up with `cancelUpload`.
 */

export interface RequestUploadInput {
  productId: string;
  /** Left out for the product's own photos. */
  pieceId?: string | null | undefined;
  contentType: string;
  bytes: number;
  /** A replacement keeps the photo's place and does not count towards the 5. */
  replacesPhotoId?: string | null | undefined;
}

type Requested = PricingResult<{ uploadId: string; url: string; headers: Record<string, string> }>;

const optionalId = (value: unknown) => value === undefined || value === null || isId(value);

/**
 * `session` comes from the server's own session lookup (`requireAdminSession`), never from the
 * browser; it is checked again under the lock.
 */
export async function requestUpload(
  session: AdminSession,
  input: RequestUploadInput,
  deps: PhotoDeps = photoDeps(),
): Promise<Requested> {
  const { viewer } = session;
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const { productId, contentType, bytes } = input;
  if (!isId(productId) || !optionalId(input.pieceId) || !optionalId(input.replacesPhotoId)) return refuse('not_found');
  const pieceId = input.pieceId ?? null;
  const replacesPhotoId = input.replacesPhotoId ?? null;
  if (typeof contentType !== 'string' || !PHOTO_TYPES.includes(contentType)) return refuse('photo_type');
  if (!Number.isSafeInteger(bytes) || bytes < 1) return refuse('invalid_details');
  if (bytes > MAX_PHOTO_BYTES) return refuse('photo_too_large');
  const { storage } = deps;
  if (!storage) return refuse('photos_off');
  try {
    if (!(await allowActionFor('upload', viewer.id, deps))) return refuse('too_many_requests');
  } catch (error) {
    logPhotoProblem('the upload limit could not be checked', error);
    return refuse('unavailable');
  }
  // The local folder has no rule that removes old files, so they are removed as uploads are asked for.
  await removeExpiredUploads(deps);

  const created = await inTransaction(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.edit');
    await requireLiveSession(tx, session, 'products.edit');
    await takePricingLock(tx);
    await editableProduct(tx, actor.role, productId);
    await checkPiece(tx, productId, pieceId);
    if (replacesPhotoId) {
      const photo = await findPhoto(tx, replacesPhotoId);
      if (!photo || photo.productId !== productId || photo.pieceId !== pieceId) stop('not_found');
    } else if ((await placesTaken(tx, productId, pieceId)) >= MAX_PHOTOS) {
      stop('too_many_photos');
    }
    const [row] = await tx
      .insert(catalogPhotoUploads)
      .values({
        productId,
        pieceId,
        key: `pending/${randomUUID()}`,
        contentType,
        bytes,
        createdBy: actor.id,
        expiresAt: sql`now() + make_interval(mins => ${UPLOAD_MINUTES})`,
        replacesPhotoId,
      })
      .returning({ id: catalogPhotoUploads.id, key: catalogPhotoUploads.key });
    return { ok: true as const, ...row! };
  });
  if (!created.ok) return created;

  try {
    const link = await storage.createUpload(created.key, contentType, bytes);
    return { ok: true, uploadId: created.id, url: link.url, headers: link.headers };
  } catch (error) {
    logPhotoProblem('the upload link could not be made', error);
    await deps.db.delete(catalogPhotoUploads).where(eq(catalogPhotoUploads.id, created.id));
    return refuse('unavailable');
  }
}

/** The new files of a finished upload, ready to record. */
interface NewFiles {
  keyPrefix: string;
  width: number;
  height: number;
}

/**
 * A refusal, and whether the upload was given up for good. When it was, its row is already gone and
 * the caller removes its file.
 */
type Checked<T> = ({ ok: true } & T) | (PricingRefusal & { discarded?: CatalogPhotoUpload });

type Recorded = { photoId: string; version: number; oldFiles: string[] };

/** Records the photo: a new one goes last, a replacement keeps its place and description. */
async function record(
  tx: AuditTransaction,
  upload: CatalogPhotoUpload,
  product: Awaited<ReturnType<typeof editableProduct>>,
  files: NewFiles,
  actorId: string,
): Promise<Recorded> {
  let photoId: string;
  let position: number;
  let oldFiles: string[] = [];
  if (upload.replacesPhotoId) {
    const old = (await findPhoto(tx, upload.replacesPhotoId))!;
    await tx.update(catalogPhotos).set({ ...files, sample: false }).where(eq(catalogPhotos.id, old.id));
    ({ id: photoId, position } = old);
    oldFiles = filesOf(old);
  } else {
    position = await photoCount(tx, upload.productId, upload.pieceId);
    const [row] = await tx
      .insert(catalogPhotos)
      .values({ ...files, productId: upload.productId, pieceId: upload.pieceId, position, alt: product.name.slice(0, MAX_ALT_LENGTH), createdBy: actorId })
      .returning({ id: catalogPhotos.id });
    photoId = row!.id;
  }
  await tx.delete(catalogPhotoUploads).where(eq(catalogPhotoUploads.id, upload.id));
  const version = await bumpProduct(tx, product, {}, actorId);
  await recordAudit(tx, {
    userId: actorId,
    action: upload.replacesPhotoId ? 'photo.replaced' : 'photo.added',
    entityType: 'product',
    entityId: upload.productId,
    details: { version, photoId, pieceId: upload.pieceId, position, width: files.width, height: files.height },
  });
  return { photoId, version, oldFiles };
}

/**
 * Checks the upload under the pricing lock, and with `files` records it. Anything that refuses for
 * good (the person, the product, the limit, an upload run out) gives the upload up. Another person's
 * upload is left alone.
 */
function settle(deps: PhotoDeps, session: AdminSession, uploadId: string): Promise<Checked<{ upload: CatalogPhotoUpload }>>;
function settle(deps: PhotoDeps, session: AdminSession, uploadId: string, files: NewFiles): Promise<Checked<Recorded>>;
function settle(deps: PhotoDeps, session: AdminSession, uploadId: string, files?: NewFiles) {
  const { viewer } = session;
  return inTransaction<Checked<{ upload: CatalogPhotoUpload } | Recorded>>(deps, async (tx) => {
    // A refused person still gives up their own upload, below.
    const refused = (error: unknown) => {
      if (!(error instanceof Refused)) throw error;
      return error;
    };
    const actor = await requireActor(tx, viewer, 'products.edit').catch(refused);
    const ended = actor instanceof Refused ? null : await requireLiveSession(tx, session, 'products.edit').catch(refused);
    await takePricingLock(tx);
    const [upload] = await tx
      .select({ row: catalogPhotoUploads, expired: sql<boolean>`${catalogPhotoUploads.expiresAt} <= now()` })
      .from(catalogPhotoUploads)
      .where(eq(catalogPhotoUploads.id, uploadId))
      // Held until this request ends, so a clean-up that runs meanwhile leaves the row to it.
      .for('update');
    if (!upload || upload.row.createdBy !== viewer.id) stop('not_found');
    const { row } = upload;
    try {
      if (actor instanceof Refused) throw actor;
      if (ended) throw ended;
      if (upload.expired) stop('upload_expired');
      const product = await editableProduct(tx, actor.role, row.productId);
      if (row.replacesPhotoId) {
        if (!(await findPhoto(tx, row.replacesPhotoId))) stop('not_found');
      } else if ((await photoCount(tx, row.productId, row.pieceId)) >= MAX_PHOTOS) {
        stop('too_many_photos');
      }
      if (!files) return { ok: true, upload: row };
      return { ok: true, ...(await record(tx, row, product, files, actor.id)) };
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      await tx.delete(catalogPhotoUploads).where(eq(catalogPhotoUploads.id, row.id));
      return { ...error.refusal, discarded: row };
    }
  });
}

const PROCESSING_REFUSALS: Record<Extract<ProcessedPhoto, { ok: false }>['reason'], PricingRefusalReason> = {
  too_large: 'photo_too_large',
  wrong_type: 'photo_type',
  too_many_pixels: 'photo_too_many_pixels',
  unreadable: 'photo_unreadable',
};

type Fetched = { ok: true; photo: Extract<ProcessedPhoto, { ok: true }> } | { ok: false; refusal: PricingRefusal; giveUp: boolean };

/** Checks the stored size before reading anything, then reads and rewrites the picture. */
async function fetchAndProcess(storage: PhotoStorage, upload: CatalogPhotoUpload): Promise<Fetched> {
  const giveUp = (reason: PricingRefusalReason): Fetched => ({ ok: false, refusal: refuse(reason), giveUp: true });
  let body: Buffer;
  try {
    // Cloudflare may not enforce the signed length, so it is checked here.
    const size = await storage.size(upload.key);
    if (size === null) {
      // Also what a wrongly named bucket looks like.
      logPhotoProblem('an upload was finished but its file is not in storage');
      return giveUp('upload_failed');
    }
    if (size > MAX_PHOTO_BYTES) return giveUp('photo_too_large');
    if (size !== upload.bytes) return giveUp('upload_failed');
    // The file could be sent again after it was measured, so no more than declared is read.
    body = await storage.read(upload.key, upload.bytes);
  } catch (error) {
    if (error instanceof StorageTooLarge) return giveUp('upload_failed');
    logPhotoProblem('an upload could not be read', error);
    return { ok: false, refusal: refuse('unavailable'), giveUp: false };
  }
  // Or sent again shorter.
  if (body.length !== upload.bytes) return giveUp('upload_failed');
  const photo = await processPhoto(body);
  return photo.ok ? { ok: true, photo } : giveUp(PROCESSING_REFUSALS[photo.reason]);
}

/** Stores every size, or none: on a failure the ones written are removed. */
async function writeVariants(storage: PhotoStorage, keyPrefix: string, variants: { width: number; body: Buffer }[]) {
  const written: string[] = [];
  try {
    for (const { width, body } of variants) {
      const key = variantKey(keyPrefix, width);
      written.push(key);
      await storage.write(key, body, 'image/webp');
    }
    return { ok: true as const, written };
  } catch (error) {
    logPhotoProblem('a processed photo could not be stored', error);
    await removeFiles(storage, written);
    return { ok: false as const };
  }
}

type Finished = PricingResult<{ photoId: string; version: number }>;

/** `session` as for `requestUpload`. */
export async function finishUpload(
  session: AdminSession,
  input: { uploadId: string },
  deps: PhotoDeps = photoDeps(),
): Promise<Finished> {
  const { viewer } = session;
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  if (!input || !isId(input.uploadId)) return refuse('not_found');
  const { storage } = deps;
  if (!storage) return refuse('photos_off');

  const checked = await settle(deps, session, input.uploadId);
  if (!checked.ok) return giveUp(storage, checked);
  const { upload } = checked;

  if (!enterPhotoQueue()) return refuse('busy', PHOTOS_BUSY);
  let fetched: Fetched;
  try {
    fetched = await fetchAndProcess(storage, upload);
  } finally {
    leavePhotoQueue();
  }
  if (!fetched.ok) {
    if (fetched.giveUp) {
      await deps.db.delete(catalogPhotoUploads).where(eq(catalogPhotoUploads.id, upload.id));
      await removeFiles(storage, [upload.key]);
    }
    return fetched.refusal;
  }

  const { variants, width, height } = fetched.photo;
  const keyPrefix = `photos/${upload.productId}/${randomUUID()}`;
  const stored = await writeVariants(storage, keyPrefix, variants);
  if (!stored.ok) return refuse('unavailable');

  let recorded: Checked<Recorded>;
  try {
    recorded = await settle(deps, session, upload.id, { keyPrefix, width, height });
  } catch (error) {
    // Something unforeseen: the files just written belong to no photo, so they must not be left.
    await removeFiles(storage, stored.written);
    throw error;
  }
  if (!recorded.ok) {
    await removeFiles(storage, stored.written);
    // The upload may have been removed meanwhile, with or without its file.
    if (recorded.reason === 'not_found') await removeFiles(storage, [upload.key]);
    return giveUp(storage, recorded);
  }
  await removeFiles(storage, [upload.key, ...recorded.oldFiles]);
  return { ok: true, photoId: recorded.photoId, version: recorded.version };
}

async function giveUp(storage: PhotoStorage, refused: PricingRefusal & { discarded?: CatalogPhotoUpload }): Promise<PricingRefusal> {
  const { discarded, ...refusal } = refused;
  if (discarded) await removeFiles(storage, [discarded.key]);
  return refusal;
}

/**
 * Gives up an upload that will not be finished (the file did not arrive, or another was chosen), so it
 * stops holding a place. Only the person who started it, who may still edit products. `session` as for
 * `requestUpload`.
 */
export async function cancelUpload(
  session: AdminSession,
  input: { uploadId: string },
  deps: PhotoDeps = photoDeps(),
): Promise<PricingResult> {
  const { viewer } = session;
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  if (!input || !isId(input.uploadId)) return refuse('not_found');

  const gone = await inTransaction(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.edit');
    await requireLiveSession(tx, session, 'products.edit');
    await takePricingLock(tx);
    const [row] = await tx
      .delete(catalogPhotoUploads)
      .where(and(eq(catalogPhotoUploads.id, input.uploadId), eq(catalogPhotoUploads.createdBy, viewer.id)))
      .returning({ key: catalogPhotoUploads.key });
    if (!row) stop('not_found');
    return { ok: true as const, key: row.key };
  });
  if (!gone.ok) return gone;
  await removeFiles(deps.storage, [gone.key]);
  return { ok: true };
}

/** How many expired uploads one request removes, so the clean-up never makes a request slow. */
export const EXPIRED_PER_CLEAN_UP = 20;

/** Removes some uploads that ran out, oldest first, and their files. Returns how many. Never throws. */
export async function removeExpiredUploads(deps: PhotoDeps = photoDeps(), limit = EXPIRED_PER_CLEAN_UP): Promise<number> {
  try {
    const oldest = deps.db
      .select({ id: catalogPhotoUploads.id })
      .from(catalogPhotoUploads)
      .where(lte(catalogPhotoUploads.expiresAt, sql`now()`))
      .orderBy(asc(catalogPhotoUploads.expiresAt))
      .limit(limit)
      // Rows another request is removing (or finishing) are left to it.
      .for('update', { skipLocked: true });
    const gone = await deps.db
      .delete(catalogPhotoUploads)
      .where(inArray(catalogPhotoUploads.id, oldest))
      .returning({ key: catalogPhotoUploads.key });
    await removeFiles(
      deps.storage,
      gone.map((row) => row.key),
    );
    return gone.length;
  } catch (error) {
    logPhotoProblem('expired uploads could not be removed', error);
    return 0;
  }
}
