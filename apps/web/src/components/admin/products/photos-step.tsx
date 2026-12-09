'use client';

/** Step 2: the product's photos, and optionally each piece's. For the real screen and practice. */
import type { ReactNode } from 'react';
import { MAX_PHOTOS } from '../../../lib/photo-files';
import { MESSAGES } from '../../../lib/refusal-messages';
import type { ProductView } from '../../../server/admin/product-reads';
import styles from '../admin.module.css';
import { PhotoSet, type PhotoStepActions } from './photos-list';
import own from './products.module.css';

export type { PhotoStepActions };

export function PhotosStep({
  product,
  editable,
  uploadsOn,
  actions,
  next,
  practice = false,
}: {
  product: Pick<ProductView, 'id' | 'version' | 'state' | 'tracking' | 'photos' | 'pieces'>;
  editable: boolean;
  uploadsOn: boolean;
  actions: PhotoStepActions;
  next: ReactNode;
  /** In practice no picture is sent or kept, so what the real screen says about that changes. */
  practice?: boolean;
}) {
  const shared = { productId: product.id, version: product.version, editable, uploadsOn, actions };
  const of = (pieceId: string | null) => product.photos.filter((photo) => photo.pieceId === pieceId);
  const pieces = product.tracking === 'piece' ? product.pieces.filter((piece) => editable || of(piece.id).length > 0) : [];
  return (
    <>
      <section aria-labelledby="product-photos">
        <h2 id="product-photos">Product photos</h2>
        <p>
          Up to {MAX_PHOTOS} photos. The first is the main one, shown in the product list.
          {practice ? '' : ' Hidden data such as where a photo was taken is removed.'}
        </p>
        {practice ? (
          <p className={styles.notice}>
            Practice photos are shown from this device only. They are never uploaded, and they are not kept: when you leave this
            page they are gone.
          </p>
        ) : null}
        {!editable && product.state === 'published' ? (
          <p>This product is published. Only the Owner and Managers can change its photos.</p>
        ) : null}
        {editable && !uploadsOn ? <p className={styles.notice}>{MESSAGES.photos_off}</p> : null}
        <PhotoSet {...shared} pieceId={null} photos={of(null)} />
      </section>
      {pieces.length ? (
        <section aria-labelledby="piece-photos">
          <h2 id="piece-photos">Photos of single pieces (optional)</h2>
          <p>Extra photos of one particular piece. They do not count as product photos.</p>
          {pieces.map((piece) => (
            <details key={piece.id}>
              <summary className={own.summary}>
                Photos of {piece.code} ({of(piece.id).length} of {MAX_PHOTOS})
              </summary>
              <PhotoSet {...shared} pieceId={piece.id} pieceCode={piece.code} photos={of(piece.id)} />
            </details>
          ))}
        </section>
      ) : null}
      {next}
    </>
  );
}
