/** The photos of a product that does not exist yet: held in the browser until it is saved. */
import { useEffect, useRef, useState } from 'react';
import { MAX_PHOTOS } from '../../../lib/photo-files';
import list from '../list/list.module.css';
import { FULL, PhotoPicker, photoRefusal } from '../page/photo-picker';
import styles from '../page/photos.module.css';
import own from './quick-add.module.css';

export interface Held {
  id: number;
  file: File;
  preview: string;
}

let count = 0;

export function useHeldPhotos() {
  const [photos, setPhotos] = useState<Held[]>([]);
  const [refused, setRefused] = useState<string[]>([]);
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  useEffect(() => () => latest.current.forEach((one) => URL.revokeObjectURL?.(one.preview)), []);

  return {
    photos,
    refused,
    add: (files: File[]) => {
      const said: string[] = [];
      const next = [...photos];
      for (const file of files) {
        const why = photoRefusal(file);
        if (why) said.push(`${file.name}: ${why}`);
        else if (next.length >= MAX_PHOTOS) {
          if (!said.includes(FULL)) said.push(FULL);
        } else next.push({ id: (count += 1), file, preview: URL.createObjectURL?.(file) ?? '' });
      }
      setPhotos(next);
      setRefused(said);
    },
    remove: (id: number) => {
      const gone = photos.find((one) => one.id === id);
      if (gone) URL.revokeObjectURL?.(gone.preview);
      setPhotos(photos.filter((one) => one.id !== id));
      setRefused([]);
    },
    move: (id: number, to: number) => {
      const one = photos.find((photo) => photo.id === id);
      if (!one || to < 0 || to >= photos.length) return;
      const rest = photos.filter((photo) => photo !== one);
      setPhotos([...rest.slice(0, to), one, ...rest.slice(to)]);
    },
  };
}

export function HeldPhotos({ held, fixed }: { held: ReturnType<typeof useHeldPhotos>; fixed: boolean }) {
  const { photos, refused } = held;
  const dragged = useRef<number | null>(null);
  return (
    <div className={own.field}>
      <p className={own.labelRow}>
        <span className={own.label}>Photo</span>
        {photos.length ? <span className={styles.count}>{`${photos.length} of ${MAX_PHOTOS}`}</span> : null}
      </p>
      {photos.length ? (
        <ul className={`${styles.tiles} ${own.tiles}`}>
          {photos.map((photo, at) => (
            <li
              key={photo.id}
              className={styles.tile}
              draggable={!fixed}
              onDragStart={() => (dragged.current = photo.id)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged.current !== null) held.move(dragged.current, at);
                dragged.current = null;
              }}
            >
              {/* The browser's own copy of the file, not yet anywhere else. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className={styles.picture} src={photo.preview} alt={`Photo ${at + 1}`} />
              {at === 0 ? <span className={`${list.stamp} ${styles.main}`}>MAIN</span> : null}
              {fixed ? null : (
                <div className={own.tileActions}>
                  <button type="button" className={own.small} aria-label={`Move photo ${at + 1} earlier`} disabled={at === 0} onClick={() => held.move(photo.id, at - 1)}>
                    ←
                  </button>
                  <button type="button" className={own.small} aria-label={`Move photo ${at + 1} later`} disabled={at === photos.length - 1} onClick={() => held.move(photo.id, at + 1)}>
                    →
                  </button>
                  <button type="button" className={own.small} aria-label={`Remove photo ${at + 1}`} onClick={() => held.remove(photo.id)}>
                    ✕
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {fixed ? null : <PhotoPicker onFiles={held.add} count={photos.length} />}
      {refused.length ? (
        <div role="alert" className={own.problem}>
          {refused.map((words) => (
            <p key={words}>{words}</p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
