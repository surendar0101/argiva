/**
 * Photos in practice: the same steps as the real upload, but the file is handed over in the browser
 * (`put`) and held there. Nothing is sent or stored.
 */
import { can } from '@argiva/domain';
import { MESSAGES } from '../../../../lib/refusal-messages';
import type { ProductDesk } from '../../../../modules/products/desk';
import { quickRefusal, type FinishAnswer, type UploadRequest, type UploadTicket } from '../../products/photos-flow';
import { newId } from './change';
import { addPhoto, replacePhoto } from './photo-actions';
import type { PhotoUrls } from './photo-urls';
import { practiceAnswers } from './practice-answers';
import { asServer, failed, formAction } from './practice-forms';
import { answered, memoryOf, type PracticeHost } from './practice-host';
import type { PracticeProducts } from './types';

const ADDRESS = 'practice-upload:';

export function practicePhotos(host: PracticeHost, urls: PhotoUrls): ProductDesk['photos'] {
  const answers = practiceAnswers({ tryAs: host.role, apply: host.apply, urls, openProduct: () => {}, added: () => {} }).photos;
  const { uploads } = memoryOf(host);
  const place = (state: PracticeProducts, { productId, pieceId, replacesPhotoId }: Omit<UploadRequest, 'contentType' | 'bytes'>) =>
    replacesPhotoId === null
      ? addPhoto(state, host.role, { productId, pieceId })
      : replacePhoto(state, host.role, { photoId: replacesPhotoId });
  const refused = (message: string) => ({ status: 'error' as const, message });

  /** As the server: the version sent must be the product's. */
  const changed = (action: (data: FormData) => ReturnType<ProductDesk['photos']['remove']>) =>
    formAction(host, async (data) => {
      const state = host.read()!;
      const product = state.products.find((one) =>
        data.has('photoId') ? one.photos.some((photo) => photo.id === data.get('photoId')) : one.id === data.get('productId'),
      );
      if (can(host.role, 'products.edit') && product && product.state !== 'archived' && String(product.version ?? 1) !== data.get('expectedVersion')) {
        return asServer(failed(MESSAGES.stale));
      }
      return asServer(await action(data), { invalid_alt: 'alt' });
    });

  return {
    request: (input) =>
      answered<UploadTicket>(host, refused, () => {
        if (!can(host.role, 'products.edit')) return refused(MESSAGES.forbidden);
        const problem = quickRefusal({ type: input.contentType, size: input.bytes } as File);
        if (problem) return refused(problem);
        // Tried without keeping it, to refuse now what finishing would refuse.
        const trial = place(host.read()!, input);
        if (!trial.ok) return refused(trial.message);
        const uploadId = newId();
        uploads.set(uploadId, { target: input });
        return { status: 'ready', uploadId, url: `${ADDRESS}${uploadId}`, headers: {} };
      }),
    // In place of `fetch`: the address is the one `request` gave, and the file stays here.
    put: (address, init) => {
      const upload = uploads.get((address as string).slice(ADDRESS.length));
      if (upload) upload.file = init?.body as Blob;
      return Promise.resolve({ ok: Boolean(upload) } as Response);
    },
    finish: (uploadId) =>
      answered<FinishAnswer>(host, refused, () => {
        const saved: FinishAnswer = { status: 'saved', message: 'Photo saved.' };
        const upload = uploads.get(uploadId);
        if (upload?.done) return saved;
        if (!upload?.file) return refused(MESSAGES.upload_expired);
        const outcome = host.apply((state) => place(state, upload.target));
        if (!outcome.ok) return refused(outcome.message);
        urls.hold(outcome.id!, upload.file);
        upload.done = true;
        delete upload.file;
        return saved;
      }),
    cancel: (uploadId) => {
      uploads.delete(uploadId);
      return Promise.resolve();
    },
    reorder: changed(answers.reorder),
    remove: changed(answers.remove),
    saveAlt: changed(answers.saveAlt),
  };
}
