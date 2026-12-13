'use client';

import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { photoAlt, zoomSrc, type ShopPhoto } from '../../lib/shop-photos';
import styles from './photo-zoom.module.css';

interface PhotoZoomProps {
  name: string;
  photos: ShopPhoto[];
  /** The photo shown, or null while closed. */
  index: number | null;
  onClose: () => void;
  /** -1 for the previous photo, 1 for the next. */
  onStep: (direction: -1 | 1) => void;
}

/**
 * A native modal dialog holding the largest copy of one photo. The picture is wider than the screen
 * and is panned by scrolling or pinching; arrow keys and the buttons move between photos.
 */
export function PhotoZoom({ name, photos, index, onClose, onStep }: PhotoZoomProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panRef = useRef<HTMLDivElement>(null);
  const open = index !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // A new photo starts at the top left, not wherever the last one was panned to.
  useEffect(() => {
    const pan = panRef.current;
    if (pan) {
      pan.scrollLeft = 0;
      pan.scrollTop = 0;
    }
  }, [index]);

  const photo = index === null ? undefined : photos[index];
  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    // A native modal dialog lets Tab leave for the browser's own controls; keep it going round inside instead.
    if (event.key === 'Tab') {
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button, [tabindex="0"]'));
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (first && last && !event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (first && last && event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
      return;
    }
    if (photos.length < 2) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      onStep(event.key === 'ArrowRight' ? 1 : -1);
    }
  };
  // A click on the dim area (the dialog itself, not what it holds) closes it.
  const onBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.zoom}
      aria-label={`${name} photo, zoomed`}
      onClose={onClose}
      onKeyDown={onKeyDown}
      onClick={onBackdropClick}
    >
      {photo && index !== null && (
        <div className={styles.frame}>
          <div ref={panRef} className={styles.pan} tabIndex={0} role="group" aria-label="Zoomed photo, scroll to look around">
            {/* The site serves its own sizes through the public photo route; no image service is used. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={zoomSrc(photo)}
              width={photo.width}
              height={photo.height}
              alt={photoAlt(name, photo, index, photos.length)}
              className={styles.image}
            />
          </div>
          <button type="button" className={styles.close} onClick={onClose}>
            Close
          </button>
          {photos.length > 1 && (
            <>
              <button type="button" className={`${styles.step} ${styles.prev}`} onClick={() => onStep(-1)}>
                <span aria-hidden="true">‹</span>
                <span className={styles.hidden}>Previous photo</span>
              </button>
              <button type="button" className={`${styles.step} ${styles.next}`} onClick={() => onStep(1)}>
                <span aria-hidden="true">›</span>
                <span className={styles.hidden}>Next photo</span>
              </button>
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
