'use client';

/** The photos of a product or of one piece: what each is, and arranging, describing and removing. */
import { Button } from '@argiva/ui';
import { useEffect, useRef, useState } from 'react';
import { MAX_PHOTOS } from '../../../lib/photo-files';
import type { ProductPhotoView } from '../../../server/admin/product-reads';
import { Field } from '../admin-form';
import styles from '../admin.module.css';
import type { PricingFormState } from '../form-state';
import { ReloadOffer, SaveStatus } from '../pricing/save-status';
import { useAdminAction } from '../use-admin-action';
import { useHydrated } from '../use-hydrated';
import type { UploadProblem, UploadStage, UploadTarget } from './photos-flow';
import { PhotoUploader } from './photos-upload';
import own from './products.module.css';
import { StepForm, type FormAction } from './step-form';

export interface PhotoStepActions {
  /** Sends one file; null when it was saved, or why it was not. */
  upload: (file: File, target: UploadTarget, onStage: (stage: UploadStage) => void) => Promise<UploadProblem | null>;
  reorder: FormAction;
  remove: FormAction;
  saveAlt: FormAction;
}

interface Change {
  action: FormAction;
  fields: Record<string, string | number>;
  /** Said instead of the answer's own words. */
  done?: string;
  /** The answer is announced without taking focus from the button used. */
  keepFocus?: boolean;
}

const formOf = (fields: Change['fields']) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, String(value));
  return data;
};

/** "Remove photo" asks first. Focus goes to the safe answer, and back when it is chosen. */
function RemoveButton({ name, busy, disabled, onRemove }: { name: string; busy: boolean; disabled: boolean; onRemove: () => void }) {
  const [asking, setAsking] = useState(false);
  // Set by the two buttons only, so that appearing (also twice, in strict mode) takes no focus.
  const move = useRef(false);
  const open = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!move.current) return;
    move.current = false;
    (asking ? keep : open).current?.querySelector('button')?.focus();
  }, [asking]);

  if (!asking) {
    return (
      <div ref={open} className={styles.actions}>
        <Button
          variant="outline"
          disabled={disabled}
          onClick={() => {
            move.current = true;
            setAsking(true);
          }}
        >
          Remove {name}
        </Button>
      </div>
    );
  }
  return (
    <div className={styles.notice}>
      <p>Remove {name}? It is deleted, and this cannot be undone.</p>
      <div className={styles.actions}>
        <div ref={keep}>
          <Button
            variant="outline"
            onClick={() => {
              move.current = true;
              setAsking(false);
            }}
          >
            Keep {name}
          </Button>
        </div>
        <Button
          aria-disabled={busy || undefined}
          onClick={() => {
            if (busy) return;
            move.current = true;
            setAsking(false);
            onRemove();
          }}
        >
          Yes, remove {name}
        </Button>
      </div>
    </div>
  );
}

export function PhotoSet({
  productId,
  version,
  pieceId,
  pieceCode,
  photos,
  editable,
  uploadsOn,
  actions,
}: {
  productId: string;
  /** The product's version, which every change to its photos must match. */
  version: number;
  pieceId: string | null;
  pieceCode?: string;
  photos: ProductPhotoView[];
  editable: boolean;
  uploadsOn: boolean;
  actions: PhotoStepActions;
}) {
  const hydrated = useHydrated();
  const { state, pending, run } = useAdminAction(async (change: Change): Promise<PricingFormState & { keepFocus?: boolean }> => {
    const answer = await change.action(formOf(change.fields));
    if (answer.status !== 'saved') return answer;
    return { ...answer, ...(change.done ? { message: change.done } : {}), ...(change.keepFocus ? { keepFocus: true } : {}) };
  });
  const of = pieceCode ? ` of ${pieceCode}` : '';
  const target = (replacesPhotoId: string | null): UploadTarget => ({ productId, pieceId, replacesPhotoId });

  // After a move, focus goes back to the button used, wherever that photo now is.
  const list = useRef<HTMLOListElement>(null);
  const used = useRef<{ button: string; order: string } | null>(null);
  const order = photos.map((photo) => photo.id).join(',');
  useEffect(() => {
    if (!used.current || pending || state.status !== 'saved') return;
    list.current?.querySelector<HTMLElement>(`[data-move="${used.current.button}"] button`)?.focus();
    // Done once the new order is on screen.
    if (order === used.current.order) used.current = null;
  }, [state, pending, order]);

  function move(from: number, to: number) {
    if (pending || to < 0 || to >= photos.length) return;
    const ids = photos.map((photo) => photo.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    used.current = { button: `${photos[from]!.id}:${to < from ? 'up' : 'down'}`, order: ids.join(',') };
    run({
      action: actions.reorder,
      fields: { productId, pieceId: pieceId ?? '', expectedVersion: version, photoIds: ids.join(',') },
      done: `Order saved. That photo is now photo ${to + 1} of ${photos.length}.`,
      keepFocus: true,
    });
  }

  return (
    <div className={styles.form}>
      {photos.length === 0 ? <p>No photos yet.</p> : null}
      <ol ref={list} className={styles.people}>
        {photos.map((photo, index) => {
          const name = `photo ${index + 1}${of}`;
          const arrow = (way: 'up' | 'down') => {
            const to = way === 'up' ? index - 1 : index + 1;
            return (
              <span data-move={`${photo.id}:${way}`}>
                <Button
                  variant="outline"
                  disabled={!hydrated}
                  aria-disabled={pending || to < 0 || to >= photos.length || undefined}
                  onClick={() => move(index, to)}
                >
                  Move {name} {way}
                </Button>
              </span>
            );
          };
          return (
            <li key={photo.id} className={styles.card}>
              <h3 className={styles.cardTitle}>
                Photo {index + 1}
                {of}
                {index === 0 && !pieceId ? ': the main photo' : ''}
              </h3>
              {photo.src ? (
                <>
                  {/* The staff-only route already serves a small size; Next's optimiser could not sign in to it. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className={own.photo} src={photo.src} width={photo.width} height={photo.height} alt={photo.alt} loading="lazy" />
                </>
              ) : (
                // Only practice has photos without a picture: practice photos are not kept on the device.
                <p className={styles.notice}>
                  Photo not kept. Practice photos are shown from your device only while this page is open. Replace it to see a picture
                  again.
                </p>
              )}
              {editable ? (
                <>
                  <div className={styles.actions}>
                    {arrow('up')}
                    {arrow('down')}
                  </div>
                  <StepForm action={actions.saveAlt} submitLabel={`Save description of ${name}`}>
                    <input type="hidden" name="photoId" value={photo.id} />
                    <input type="hidden" name="expectedVersion" value={version} />
                    <Field
                      name="alt"
                      label={`Description of ${name}`}
                      hint="Read aloud to people who cannot see the photo. It starts as the product name."
                      maxLength={200}
                      defaultValue={photo.alt}
                    />
                  </StepForm>
                  {uploadsOn ? (
                    <PhotoUploader
                      label={`Replace ${name}`}
                      replaces={name}
                      send={(file, onStage) => actions.upload(file, target(photo.id), onStage)}
                    />
                  ) : null}
                  <RemoveButton
                    name={name}
                    busy={pending}
                    disabled={!hydrated}
                    onRemove={() => {
                      used.current = null;
                      run({ action: actions.remove, fields: { photoId: photo.id, expectedVersion: version } });
                    }}
                  />
                </>
              ) : (
                // For those who can see: the picture's own description already reads it out.
                <p className={styles.email} aria-hidden="true">
                  {photo.alt}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {!pending && state.status === 'error' ? (
        <>
          <p className={styles.error} role="alert">
            {state.message}
          </p>
          {state.reload ? <ReloadOffer /> : null}
        </>
      ) : null}
      <SaveStatus state={state} pending={pending} takeFocus={!('keepFocus' in state)} />
      {editable && uploadsOn ? (
        <PhotoUploader
          label={`Add photos${of}`}
          full={photos.length >= MAX_PHOTOS ? `There are ${MAX_PHOTOS} photos, the most allowed. Remove or replace one.` : undefined}
          send={(file, onStage) => actions.upload(file, target(null), onStage)}
        />
      ) : null}
    </div>
  );
}
