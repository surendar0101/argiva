// The public photo route: a stored size of a photo of a published product, for anyone. Anything else,
// whatever the reason, gets the same empty 404.
import { getConfig } from '@argiva/config';
import { catalogPhotos, catalogProducts, categories, getDb } from '@argiva/db';
import { and, eq } from 'drizzle-orm';
import { variantWidths } from '../../lib/photo-files';
import { logPhotoProblem } from '../admin/photo-shared';
import { isStorageKey, photoStorage, type PhotoStorage } from '../storage';
import { MAX_PHOTO_BYTES } from './process';
import { VARIANT } from './photo-files';

type Database = ReturnType<typeof getDb>;

export interface PublicPhotoDeps {
  db: Database;
  storage: PhotoStorage | null;
  /** On the live site, sample photos are never shown. */
  production: boolean;
}

export const publicPhotoDeps = (): PublicPhotoDeps => ({
  db: getDb(),
  storage: photoStorage(),
  production: getConfig().appEnv === 'production',
});

/** The storage key of the file at `/photos/<segments>`. */
export const publicPhotoKey = (segments: readonly string[]): string => ['photos', ...segments].join('/');

/** One reply for every refusal, so nobody can tell a draft product from one that never existed. */
const notFound = () => new Response(null, { status: 404, headers: { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });

/**
 * One stored size of a recorded photo, only while its product is published in an active shop
 * category. The database is checked before storage is touched. No sign-in, no cookies.
 */
export async function servePublicPhoto(key: string, deps: PublicPhotoDeps = publicPhotoDeps()): Promise<Response> {
  const match = VARIANT.exec(key);
  if (!match || !isStorageKey(key) || !deps.storage) return notFound();
  const [, keyPrefix, width] = match;

  const [photo] = await deps.db
    .select({ width: catalogPhotos.width, sample: catalogPhotos.sample })
    .from(catalogPhotos)
    .innerJoin(catalogProducts, eq(catalogProducts.id, catalogPhotos.productId))
    .innerJoin(categories, eq(categories.id, catalogProducts.categoryId))
    .where(and(eq(catalogPhotos.keyPrefix, keyPrefix!), eq(catalogProducts.state, 'published'), eq(categories.isActive, true)));
  if (!photo || !variantWidths(photo.width).includes(Number(width))) return notFound();
  if (photo.sample && deps.production) return notFound();

  let body: Buffer;
  try {
    body = await deps.storage.read(key, MAX_PHOTO_BYTES);
  } catch (error) {
    logPhotoProblem('a stored photo could not be read', error);
    return notFound();
  }
  // Each upload gets new names, so a file never changes. Private: a shared cache would go on serving it
  // after the product is unpublished; a browser that has it may keep it for the hour.
  return new Response(new Uint8Array(body), {
    status: 200,
    headers: {
      'content-type': 'image/webp',
      'content-length': String(body.length),
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
    },
  });
}
