import { catalogPhotos, catalogPhotoUploads } from '@argiva/db';
import { and, asc, eq, ne } from 'drizzle-orm';
import { isPhotoAlt } from '../../lib/photo-files';
import { neededWhilePublishedMessage } from '../../lib/refusal-messages';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditTransaction } from './audit';
import {
  checkPiece,
  editableProduct,
  filesOf,
  findPhoto,
  inSlot,
  photoCount,
  photoDeps,
  removeFiles,
  type PhotoDeps,
} from './photo-shared';
import {
  inTransaction,
  isId,
  mayAttempt,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  type PricingRefusal,
  type PricingResult,
} from './pricing-shared';
import { bumpProduct } from './product-writes';

/**
 * Ordering, removing and describing photos (uploads are in photo-uploads.ts). Who: anyone who may
 * change the product's details (`products.edit`, and a Catalog Editor on drafts only). Each change
 * raises the product's version, which `expectedVersion` must match. A published product keeps at least
 * one photo of its own; replacing it is allowed.
 */

export { cancelUpload, finishUpload, removeExpiredUploads, requestUpload } from './photo-uploads';

type Saved = PricingResult<{ version: number }>;

/** Up to 200 characters of ordinary text, without line breaks or control characters. */

const checkVersion = (value: unknown): PricingRefusal | null =>
  Number.isSafeInteger(value) ? null : refuse('invalid_details');

/** The photo and its product, which this person may change at the version they saw. */
async function editablePhoto(tx: AuditTransaction, viewer: Viewer, photoId: string, expectedVersion: number) {
  const actor = await requireActor(tx, viewer, 'products.edit');
  await takePricingLock(tx);
  const photo = await findPhoto(tx, photoId);
  if (!photo) stop('not_found');
  const product = await editableProduct(tx, actor.role, photo.productId);
  if (product.version !== expectedVersion) stop('stale');
  return { actor, photo, product };
}

/** Numbers the photos 0, 1, 2… in this order. */
async function renumber(tx: AuditTransaction, ids: readonly string[]): Promise<void> {
  for (const [position, id] of ids.entries()) {
    await tx
      .update(catalogPhotos)
      .set({ position })
      .where(and(eq(catalogPhotos.id, id), ne(catalogPhotos.position, position)));
  }
}

const slotIds = async (tx: AuditTransaction, productId: string, pieceId: string | null) =>
  (
    await tx
      .select({ id: catalogPhotos.id })
      .from(catalogPhotos)
      .where(inSlot(catalogPhotos, productId, pieceId))
      .orderBy(asc(catalogPhotos.position), asc(catalogPhotos.createdAt))
  ).map((row) => row.id);

export interface ReorderInput {
  productId: string;
  /** Left out for the product's own photos. */
  pieceId?: string | null | undefined;
  expectedVersion: number;
  /** Every photo of the product (or piece), the main one first. */
  photoIds: string[];
}

export async function reorderPhotos(viewer: Viewer, input: ReorderInput, deps: PhotoDeps = photoDeps()): Promise<Saved> {
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const { productId, expectedVersion, photoIds } = input;
  const pieceId = input.pieceId ?? null;
  if (!isId(productId) || (pieceId !== null && !isId(pieceId))) return refuse('not_found');
  const bad = checkVersion(expectedVersion);
  if (bad) return bad;
  if (!Array.isArray(photoIds) || photoIds.length > 20 || !photoIds.every(isId)) return refuse('invalid_details');

  return inTransaction<Saved>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.edit');
    await takePricingLock(tx);
    const product = await editableProduct(tx, actor.role, productId);
    await checkPiece(tx, productId, pieceId);
    if (product.version !== expectedVersion) stop('stale');
    const current = await slotIds(tx, productId, pieceId);
    // Not exactly the photos there are now: something was added or removed since.
    const same = photoIds.length === current.length && new Set(photoIds).size === current.length;
    if (!same || !photoIds.every((id) => current.includes(id))) stop('stale');
    if (photoIds.every((id, index) => current[index] === id)) stop('nothing_changed');
    await renumber(tx, photoIds);
    const version = await bumpProduct(tx, product, {}, actor.id);
    await recordAudit(tx, {
      userId: actor.id,
      action: 'photo.reordered',
      entityType: 'product',
      entityId: productId,
      details: { version, pieceId, from: current.join(', '), to: photoIds.join(', ') },
    });
    return { ok: true, version };
  });
}

export interface PhotoTarget {
  photoId: string;
  /** The product's version. */
  expectedVersion: number;
}

/**
 * Removes the photo, any replacement waiting for it, and then their files. Refused for a published
 * product's last own photo.
 */
export async function removePhoto(viewer: Viewer, input: PhotoTarget, deps: PhotoDeps = photoDeps()): Promise<Saved> {
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  if (!input || typeof input !== 'object' || !isId(input.photoId)) return refuse('not_found');
  const bad = checkVersion(input.expectedVersion);
  if (bad) return bad;

  const done = await inTransaction(deps, async (tx) => {
    const { actor, photo, product } = await editablePhoto(tx, viewer, input.photoId, input.expectedVersion);
    if (product.state === 'published' && !photo.pieceId && (await photoCount(tx, photo.productId, null)) === 1) {
      stop('needed_while_published', neededWhilePublishedMessage(['photo']));
    }
    // Read before the photo goes: removing it would drop these rows and leave their files behind.
    const waiting = await tx
      .delete(catalogPhotoUploads)
      .where(eq(catalogPhotoUploads.replacesPhotoId, photo.id))
      .returning({ key: catalogPhotoUploads.key });
    await tx.delete(catalogPhotos).where(eq(catalogPhotos.id, photo.id));
    await renumber(tx, await slotIds(tx, photo.productId, photo.pieceId));
    const version = await bumpProduct(tx, product, {}, actor.id);
    await recordAudit(tx, {
      userId: actor.id,
      action: 'photo.removed',
      entityType: 'product',
      entityId: photo.productId,
      details: { version, photoId: photo.id, pieceId: photo.pieceId, position: photo.position },
    });
    return { ok: true as const, version, files: [...filesOf(photo), ...waiting.map((row) => row.key)] };
  });
  if (!done.ok) return done;
  // After the change is saved; a file that cannot be removed is logged, never a reason to refuse.
  await removeFiles(deps.storage, done.files);
  return { ok: true, version: done.version };
}

/** The description for screen readers. It starts as the product name. */
export async function setPhotoAlt(
  viewer: Viewer,
  input: PhotoTarget & { alt: string },
  deps: PhotoDeps = photoDeps(),
): Promise<Saved> {
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  if (!input || typeof input !== 'object' || !isId(input.photoId)) return refuse('not_found');
  const bad = checkVersion(input.expectedVersion);
  if (bad) return bad;
  const alt = typeof input.alt === 'string' ? input.alt.trim() : '';
  if (!isPhotoAlt(alt)) return refuse('invalid_alt');

  return inTransaction<Saved>(deps, async (tx) => {
    const { actor, photo, product } = await editablePhoto(tx, viewer, input.photoId, input.expectedVersion);
    if (photo.alt === alt) stop('nothing_changed');
    await tx.update(catalogPhotos).set({ alt }).where(eq(catalogPhotos.id, photo.id));
    const version = await bumpProduct(tx, product, {}, actor.id);
    await recordAudit(tx, {
      userId: actor.id,
      action: 'photo.alt_changed',
      entityType: 'product',
      entityId: photo.productId,
      details: { version, photoId: photo.id, from: photo.alt, to: alt },
    });
    return { ok: true, version };
  });
}
