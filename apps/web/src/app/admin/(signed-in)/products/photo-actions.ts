'use server';

import { revalidatePath } from 'next/cache';
import type { PricingFormState } from '../../../../components/admin/form-state';
import type { FinishAnswer, UploadRequest, UploadTicket } from '../../../../components/admin/products/photos-flow';
import { refusedAt } from '../../../../lib/product-answer';
import type { Viewer } from '../../../../server/auth/guard';
import { openAdminAction, openAdminSessionAction } from '../../../../server/admin/open-admin';
import { cancelUpload, finishUpload, removePhoto, reorderPhotos, requestUpload, setPhotoAlt } from '../../../../server/admin/photos';

/*
 * Photos. Uploading takes the session from the server's own lookup (`requireAdminSession`, through
 * `openAdminSessionAction`) and passes it on unchanged; nothing about who is asking comes from the
 * browser. A refusal never redraws the screen, so nothing typed is lost.
 */

const redraw = () => revalidatePath('/admin', 'layout');

function saved(message: string): PricingFormState {
  redraw();
  return { status: 'saved', message };
}

export async function requestPhotoUploadAction(input: UploadRequest): Promise<UploadTicket> {
  const gate = await openAdminSessionAction('products.edit');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const { productId, pieceId, contentType, bytes, replacesPhotoId } = input ?? ({} as UploadRequest);
  const result = await requestUpload(gate.session, { productId, pieceId, contentType, bytes, replacesPhotoId });
  if (!result.ok) return { status: 'error', message: result.message };
  return { status: 'ready', uploadId: result.uploadId, url: result.url, headers: result.headers };
}

export async function finishPhotoUploadAction(uploadId: string): Promise<FinishAnswer> {
  const gate = await openAdminSessionAction('products.edit');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const result = await finishUpload(gate.session, { uploadId });
  if (result.ok) return saved('Photo saved.');
  // The upload is still there after these, so finishing it again may work.
  const retry = result.reason === 'busy' || result.reason === 'unavailable';
  return { status: 'error', message: result.message, ...(retry ? { retry } : {}) };
}

/** Frees the place of an upload that will not be finished. If it cannot, the upload runs out by itself. */
export async function cancelPhotoUploadAction(uploadId: string): Promise<void> {
  const gate = await openAdminSessionAction('products.edit');
  if (gate.allowed) await cancelUpload(gate.session, { uploadId });
}

const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};
const version = (data: FormData): number => Number(text(data, 'expectedVersion') || Number.NaN);

async function edit(work: (viewer: Viewer) => Promise<PricingFormState>): Promise<PricingFormState> {
  const gate = await openAdminAction('products.edit');
  return gate.allowed ? work(gate.viewer) : { status: 'error', message: gate.message };
}

export async function reorderPhotosAction(data: FormData): Promise<PricingFormState> {
  return edit(async (viewer) => {
    const result = await reorderPhotos(viewer, {
      productId: text(data, 'productId'),
      pieceId: text(data, 'pieceId') || null,
      expectedVersion: version(data),
      photoIds: text(data, 'photoIds').split(','),
    });
    return result.ok ? saved('Order saved.') : refusedAt(result);
  });
}

export async function removePhotoAction(data: FormData): Promise<PricingFormState> {
  return edit(async (viewer) => {
    const result = await removePhoto(viewer, { photoId: text(data, 'photoId'), expectedVersion: version(data) });
    return result.ok ? saved('Photo removed.') : refusedAt(result);
  });
}

export async function savePhotoAltAction(data: FormData): Promise<PricingFormState> {
  return edit(async (viewer) => {
    const result = await setPhotoAlt(viewer, {
      photoId: text(data, 'photoId'),
      expectedVersion: version(data),
      alt: text(data, 'alt'),
    });
    return result.ok ? saved('Description saved.') : refusedAt(result, { invalid_alt: 'alt' });
  });
}
