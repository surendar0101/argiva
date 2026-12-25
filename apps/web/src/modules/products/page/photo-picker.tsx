/**
 * "Take photo" and "Choose", with the photo guide: the part of the photo area that knows nothing of a
 * product, so that Quick add can use it for photos it still holds in the browser.
 */
import { useId, useRef, useState } from 'react';
import { MAX_PHOTO_BYTES, MAX_PHOTOS, PHOTO_TYPES } from '../../../lib/photo-files';
import { useHydrated } from '../../../components/admin/use-hydrated';
import { guideWanted, PhotoGuide } from './photo-guide';
import styles from './photos.module.css';

export const FULL = `${MAX_PHOTOS} photos already. Remove one to add another`;

const MB = 1024 * 1024;
export const NOT_A_PHOTO = 'This file is not a photo (JPEG, PNG or WebP). HEIC and PDF cannot be used.';

/** Why this file can never be sent, or null. The server checks again, by the file's own bytes. */
export function photoRefusal(file: File): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return NOT_A_PHOTO;
  if (file.size > MAX_PHOTO_BYTES) {
    // Rounded up, so that a file just over the limit is not told it is the limit.
    return `Too big: ${Math.ceil(file.size / MB)} MB. The limit is ${MAX_PHOTO_BYTES / MB} MB`;
  }
  return file.size > 0 ? null : 'This file is empty. Choose another photo.';
}

export function PhotoPicker({ onFiles, count }: { onFiles: (files: File[]) => void; count: number }) {
  const id = useId();
  const hydrated = useHydrated();
  const camera = useRef<HTMLInputElement>(null);
  /** `first`: opened by Take photo, which the guide then goes on to. */
  const [guide, setGuide] = useState<'first' | 'link' | null>(null);

  const picked = (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    // So that choosing the same file again is noticed.
    input.value = '';
    if (files.length) onFiles(files);
  };

  return (
    <div>
      <div className={styles.pickers}>
        <span className={styles.control}>
          <input
            ref={camera}
            id={`${id}-camera`}
            className={styles.file}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            capture="environment"
            disabled={!hydrated}
            onClick={(event) => {
              if (!guideWanted()) return;
              event.preventDefault();
              setGuide('first');
            }}
            onChange={(event) => picked(event.currentTarget)}
          />
          <label htmlFor={`${id}-camera`} className={styles.pick}>
            {count ? 'Take another' : 'Take photo'}
          </label>
        </span>
        <span className={styles.control}>
          <input
            id={`${id}-choose`}
            className={styles.file}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            multiple
            disabled={!hydrated}
            onChange={(event) => picked(event.currentTarget)}
          />
          <label htmlFor={`${id}-choose`} className={styles.pick}>
            Choose
          </label>
        </span>
      </div>
      <button type="button" className={styles.link} onClick={() => setGuide('link')}>
        How to take a good photo
      </button>
      {guide ? (
        <PhotoGuide
          onClose={() => setGuide(null)}
          // The guide is remembered as seen before this, so the click is not stopped again.
          onTake={guide === 'first' ? () => camera.current?.click() : undefined}
        />
      ) : null}
    </div>
  );
}
