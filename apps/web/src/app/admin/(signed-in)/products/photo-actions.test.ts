// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cancelPhotoUploadAction,
  finishPhotoUploadAction,
  removePhotoAction,
  reorderPhotosAction,
  requestPhotoUploadAction,
  savePhotoAltAction,
} from './photo-actions';
import { publishProductAction, unpublishProductAction } from './publish-actions';

const m = vi.hoisted(() => ({
  openAdminAction: vi.fn(),
  openAdminSessionAction: vi.fn(),
  revalidatePath: vi.fn(),
  requestUpload: vi.fn(),
  finishUpload: vi.fn(),
  cancelUpload: vi.fn(),
  reorderPhotos: vi.fn(),
  removePhoto: vi.fn(),
  setPhotoAlt: vi.fn(),
  publishProduct: vi.fn(),
  unpublishProduct: vi.fn(),
}));
vi.mock('../../../../server/admin/open-admin', () => ({
  openAdminAction: m.openAdminAction,
  openAdminSessionAction: m.openAdminSessionAction,
}));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));
vi.mock('../../../../server/admin/photos', () => ({
  requestUpload: m.requestUpload,
  finishUpload: m.finishUpload,
  cancelUpload: m.cancelUpload,
  reorderPhotos: m.reorderPhotos,
  removePhoto: m.removePhoto,
  setPhotoAlt: m.setPhotoAlt,
}));
vi.mock('../../../../server/admin/publishing', () => ({ publishProduct: m.publishProduct, unpublishProduct: m.unpublishProduct }));

const viewer = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const session = { viewer, sessionToken: 'from-the-server' };
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const asked = { productId: 'p1', pieceId: null, contentType: 'image/jpeg', bytes: 10, replacesPhotoId: null };
const REFUSED = 'Your role does not allow this.';

beforeEach(() => {
  vi.resetAllMocks();
  m.openAdminAction.mockResolvedValue({ allowed: true, viewer });
  m.openAdminSessionAction.mockResolvedValue({ allowed: true, session });
});

describe('uploading', () => {
  it('passes the session the server read, unchanged, whatever the browser sends', async () => {
    m.requestUpload.mockResolvedValue({ ok: true, uploadId: 'up1', url: '/u', headers: { 'content-type': 'image/jpeg' } });
    m.finishUpload.mockResolvedValue({ ok: true, photoId: 'ph1', version: 3 });
    const forged = { ...asked, sessionToken: 'forged', viewer: { role: 'owner' } };
    expect(await requestPhotoUploadAction(forged)).toEqual({
      status: 'ready',
      uploadId: 'up1',
      url: '/u',
      headers: { 'content-type': 'image/jpeg' },
    });
    expect(m.openAdminSessionAction).toHaveBeenCalledWith('products.edit');
    expect(m.requestUpload).toHaveBeenCalledWith(session, asked);
    expect(m.requestUpload.mock.calls[0]![0]).toBe(session);
    expect(m.revalidatePath).not.toHaveBeenCalled();

    expect(await finishPhotoUploadAction('up1')).toEqual({ status: 'saved', message: 'Photo saved.' });
    expect(m.finishUpload.mock.calls[0]![0]).toBe(session);
    expect(m.finishUpload).toHaveBeenCalledWith(session, { uploadId: 'up1' });
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin', 'layout');
  });

  it('refuses a wrong role without calling a service', async () => {
    m.openAdminSessionAction.mockResolvedValue({ allowed: false, message: REFUSED });
    expect(await requestPhotoUploadAction(asked)).toEqual({ status: 'error', message: REFUSED });
    expect(await finishPhotoUploadAction('up1')).toEqual({ status: 'error', message: REFUSED });
    await cancelPhotoUploadAction('up1');
    expect(m.cancelUpload).not.toHaveBeenCalled();
    expect(m.requestUpload).not.toHaveBeenCalled();
    expect(m.finishUpload).not.toHaveBeenCalled();
  });

  it('gives the service’s reason and does not redraw', async () => {
    m.requestUpload.mockResolvedValue({ ok: false, reason: 'too_many_photos', message: 'Five already.' });
    m.finishUpload.mockResolvedValue({ ok: false, reason: 'photo_unreadable', message: 'Damaged.' });
    expect(await requestPhotoUploadAction(asked)).toEqual({ status: 'error', message: 'Five already.' });
    expect(await finishPhotoUploadAction('up1')).toEqual({ status: 'error', message: 'Damaged.' });
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });
});

describe('after a failed upload', () => {
  it('gives it up with the server’s session', async () => {
    m.cancelUpload.mockResolvedValue({ ok: true });
    await cancelPhotoUploadAction('up1');
    expect(m.openAdminSessionAction).toHaveBeenCalledWith('products.edit');
    expect(m.cancelUpload).toHaveBeenCalledWith(session, { uploadId: 'up1' });
    expect(m.cancelUpload.mock.calls[0]![0]).toBe(session);
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });

  it.each(['busy', 'unavailable'] as const)('says finishing can be tried again after %s', async (reason) => {
    m.finishUpload.mockResolvedValue({ ok: false, reason, message: 'Later.' });
    expect(await finishPhotoUploadAction('up1')).toEqual({ status: 'error', message: 'Later.', retry: true });
  });
});

const cases = [
  [
    'reorder',
    'products.edit',
    () => reorderPhotosAction(form({ productId: 'p1', pieceId: '', expectedVersion: '2', photoIds: 'b,a' })),
    () => m.reorderPhotos,
    { productId: 'p1', pieceId: null, expectedVersion: 2, photoIds: ['b', 'a'] },
  ],
  [
    'remove',
    'products.edit',
    () => removePhotoAction(form({ photoId: 'a', expectedVersion: '2' })),
    () => m.removePhoto,
    { photoId: 'a', expectedVersion: 2 },
  ],
  [
    'describe',
    'products.edit',
    () => savePhotoAltAction(form({ photoId: 'a', expectedVersion: '2', alt: 'Side view' })),
    () => m.setPhotoAlt,
    { photoId: 'a', expectedVersion: 2, alt: 'Side view' },
  ],
  [
    'publish',
    'products.manage',
    () => publishProductAction(form({ id: 'p1', expectedVersion: '2', seenPrices: 's1:1' })),
    () => m.publishProduct,
    { id: 'p1', expectedVersion: 2, seenPrices: 's1:1' },
  ],
  [
    'unpublish',
    'products.manage',
    () => unpublishProductAction(form({ id: 'p1', expectedVersion: '2' })),
    () => m.unpublishProduct,
    // Prices that were not sent match no priced product: nothing is published unseen.
    { id: 'p1', expectedVersion: 2, seenPrices: '' },
  ],
] as const;

describe.each(cases)('%s', (_name, permission, run, service, input) => {
  it('asks the guard first and refuses a wrong role', async () => {
    m.openAdminAction.mockResolvedValue({ allowed: false, message: REFUSED });
    expect(await run()).toEqual({ status: 'error', message: REFUSED });
    expect(m.openAdminAction).toHaveBeenCalledWith(permission);
    expect(service()).not.toHaveBeenCalled();
  });

  it('sends what the form holds and redraws only on success', async () => {
    service().mockResolvedValue({ ok: false, reason: 'stale', message: 'Changed.' });
    expect(await run()).toEqual({ status: 'error', message: 'Changed.', reload: true });
    expect(m.revalidatePath).not.toHaveBeenCalled();
    service().mockResolvedValue({ ok: true, version: 3, id: 'p1' });
    expect((await run()).status).toBe('saved');
    expect(service()).toHaveBeenLastCalledWith(viewer, input);
    expect(m.revalidatePath).toHaveBeenCalledWith('/admin', 'layout');
  });
});
