/**
 * Practice photos: adding, replacing, arranging, describing and removing, by the real rules. Only
 * where a photo is and its description are kept; the picture itself is held by photo-urls.ts for as
 * long as the page is open and is never sent or stored.
 */
import { lostForPublishing, mayEditDetails } from '@argiva/domain';
import { isPhotoAlt, MAX_PHOTOS } from '../../../../lib/photo-files';
import { neededWhilePublishedMessage } from '../../../../lib/refusal-messages';
import { change, newId, openProduct, refused, stop, touch } from './change';
import type { Outcome, PracticePhoto, PracticeProduct, PracticeProducts, TryAs } from './types';

/** The product, if this role may change its photos (the same people who may change its details). */
function editable(state: PracticeProducts, tryAs: TryAs, productId: string): PracticeProduct {
  const product = openProduct(state, productId);
  if (!mayEditDetails(tryAs, product.state)) stop('forbidden');
  return product;
}

const placeOf = (product: PracticeProduct, pieceId: string | null) => product.photos.filter((photo) => photo.pieceId === pieceId);

function checkPlace(product: PracticeProduct, pieceId: string | null): void {
  if (pieceId !== null && (product.tracking !== 'piece' || !product.pieces.some((piece) => piece.id === pieceId))) stop('not_found');
}

/** A published product must keep its own photo: what changing the list would take is refused. */
function checkKept(product: PracticeProduct, after: PracticePhoto[]): void {
  if (product.state !== 'published') return;
  const lost = lostForPublishing(product, { ...product, photos: after });
  if (lost.length) stop('needed_while_published', neededWhilePublishedMessage(lost));
}

/** Adds one photo at the end. The new photo's id is in the answer. */
export function addPhoto(
  state: PracticeProducts,
  tryAs: TryAs,
  { productId, pieceId }: { productId: string; pieceId: string | null },
): Outcome {
  return change(state, tryAs, 'products.edit', (next) => {
    const product = editable(next, tryAs, productId);
    checkPlace(product, pieceId);
    if (placeOf(product, pieceId).length >= MAX_PHOTOS) stop('too_many_photos');
    const id = newId();
    product.photos.push({ id, pieceId, alt: product.name.slice(0, 200) });
    touch(product);
    return { id };
  });
}

function owner(state: PracticeProducts, photoId: string): PracticeProduct {
  return state.products.find((one) => one.photos.some((photo) => photo.id === photoId)) ?? stop('not_found');
}

/** The new file takes the old one's place and keeps its description. The photo keeps its id. */
export function replacePhoto(state: PracticeProducts, tryAs: TryAs, { photoId }: { photoId: string }): Outcome {
  return change(state, tryAs, 'products.edit', (next) => {
    const product = editable(next, tryAs, owner(next, photoId).id);
    // Nothing kept here changes, but the real photo does.
    product.version = (product.version ?? 1) + 1;
    touch(product);
    return { id: photoId };
  });
}

/** Puts one place's photos in this order, which must be exactly the photos it has now. */
export function reorderPhotos(
  state: PracticeProducts,
  tryAs: TryAs,
  { productId, pieceId, photoIds }: { productId: string; pieceId: string | null; photoIds: string[] },
): Outcome {
  return change(state, tryAs, 'products.edit', (next) => {
    const product = editable(next, tryAs, productId);
    checkPlace(product, pieceId);
    const here = placeOf(product, pieceId);
    const same = photoIds.length === here.length && new Set(photoIds).size === here.length && photoIds.every((id) => here.some((one) => one.id === id));
    if (!same) stop('stale');
    if (photoIds.every((id, index) => here[index]!.id === id)) stop('nothing_changed');
    const ordered = photoIds.map((id) => here.find((one) => one.id === id)!);
    // The other places keep their order; this one takes its turns in the list in order.
    let at = 0;
    product.photos = product.photos.map((photo) => (photo.pieceId === pieceId ? ordered[at++]! : photo));
    touch(product);
  });
}

export function removePhoto(state: PracticeProducts, tryAs: TryAs, { photoId }: { photoId: string }): Outcome {
  return change(state, tryAs, 'products.edit', (next) => {
    const product = editable(next, tryAs, owner(next, photoId).id);
    const after = product.photos.filter((photo) => photo.id !== photoId);
    checkKept(product, after);
    product.photos = after;
    touch(product);
  });
}

export function setPhotoAlt(state: PracticeProducts, tryAs: TryAs, { photoId, alt }: { photoId: string; alt: string }): Outcome {
  const wanted = typeof alt === 'string' ? alt.trim() : '';
  if (!isPhotoAlt(wanted)) return refused('invalid_alt');
  return change(state, tryAs, 'products.edit', (next) => {
    const product = editable(next, tryAs, owner(next, photoId).id);
    const photo = product.photos.find((one) => one.id === photoId)!;
    if (photo.alt === wanted) stop('nothing_changed');
    photo.alt = wanted;
    touch(product);
  });
}
