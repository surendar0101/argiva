import { catalogPhotos, catalogPhotoUploads, catalogPieces, getDb } from '@argiva/db';
import { mayEditDetails } from '@argiva/domain';
import { and, count, eq, gt, isNull, sql } from 'drizzle-orm';
import { MAX_PHOTOS, PHOTO_TYPES, UPLOAD_MINUTES } from '../../lib/photo-files';
import { variantWidths } from '../photos/process';
import { photoStorage, StorageError, type PhotoStorage } from '../storage';
import type { AuditTransaction } from './audit';
import { stop, type PricingDeps } from './pricing-shared';
import { findRow } from './product-reads';

/**
 * What the photo services share. Photos have no version of their own: every change to them raises
 * the product's version, which is what `expectedVersion` means here. Files are never read, written
 * or removed while the pricing lock or a transaction is held.
 */

export { MAX_PHOTOS, PHOTO_TYPES, UPLOAD_MINUTES };

export interface PhotoDeps extends PricingDeps {
  /** Null when uploading is off. */
  storage: PhotoStorage | null;
}

export const photoDeps = (): PhotoDeps => ({ db: getDb(), storage: photoStorage() });

export const variantKey = (keyPrefix: string, width: number) => `${keyPrefix}/${width}.webp`;
export const filesOf = (photo: { keyPrefix: string; width: number }) =>
  variantWidths(photo.width).map((width) => variantKey(photo.keyPrefix, width));

/** The product's own photos (no piece), or one piece's. */
export function inSlot(table: typeof catalogPhotos | typeof catalogPhotoUploads, productId: string, pieceId: string | null) {
  return and(eq(table.productId, productId), pieceId ? eq(table.pieceId, pieceId) : isNull(table.pieceId));
}

/** Only a short, safe description: never file contents, links, keys or secrets. */
export function logPhotoProblem(what: string, error?: unknown): void {
  const reason = error instanceof StorageError ? error.message : error instanceof Error ? error.name : undefined;
  console.error(`photos: ${what}`, ...(reason ? [reason] : []));
}

/** Removes files one by one. A failure is logged and never stops the rest. */
export async function removeFiles(storage: PhotoStorage | null, keys: readonly string[]): Promise<void> {
  if (!keys.length) return;
  if (!storage) {
    logPhotoProblem(`${keys.length} file(s) could not be removed because photo storage is off`);
    return;
  }
  for (const key of keys) {
    try {
      await storage.remove(key);
    } catch (error) {
      logPhotoProblem('a file could not be removed', error);
    }
  }
}

/** The product, which must not be archived and whose details this person may change. */
export async function editableProduct(tx: AuditTransaction, role: string, productId: string) {
  const product = await findRow(tx, productId);
  if (product.state === 'archived') stop('archived');
  if (!mayEditDetails(role, product.state)) stop('forbidden');
  return product;
}

/** The piece must belong to the product. */
export async function checkPiece(tx: AuditTransaction, productId: string, pieceId: string | null): Promise<void> {
  if (!pieceId) return;
  const [piece] = await tx
    .select({ id: catalogPieces.id })
    .from(catalogPieces)
    .where(and(eq(catalogPieces.id, pieceId), eq(catalogPieces.productId, productId)));
  if (!piece) stop('not_found');
}

export async function photoCount(tx: AuditTransaction, productId: string, pieceId: string | null): Promise<number> {
  const [row] = await tx.select({ n: count() }).from(catalogPhotos).where(inSlot(catalogPhotos, productId, pieceId));
  return row?.n ?? 0;
}

/** Recorded photos, and uploads not yet finished or run out that will add one. */
export async function placesTaken(tx: AuditTransaction, productId: string, pieceId: string | null): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(catalogPhotoUploads)
    .where(
      and(
        inSlot(catalogPhotoUploads, productId, pieceId),
        gt(catalogPhotoUploads.expiresAt, sql`now()`),
        isNull(catalogPhotoUploads.replacesPhotoId),
      ),
    );
  return (await photoCount(tx, productId, pieceId)) + (row?.n ?? 0);
}

export async function findPhoto(tx: AuditTransaction, photoId: string) {
  const [photo] = await tx.select().from(catalogPhotos).where(eq(catalogPhotos.id, photoId));
  return photo;
}
