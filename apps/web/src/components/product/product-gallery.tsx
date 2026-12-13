'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { preload } from 'react-dom';
import { photoAlt, thumbSrc, type ShopPhoto } from '../../lib/shop-photos';
import styles from './product-gallery.module.css';

/** The zoom code is fetched on the first tap, so it is not part of the page's first load. */
const loadZoom = () => import('./photo-zoom');
const PhotoZoom = dynamic(() => loadZoom().then((module) => module.PhotoZoom), { ssr: false });

function prefetchZoom() {
  void loadZoom();
}

const PHOTO_SIZES = '(min-width: 60rem) 50vw, 100vw';

/** Smooth scrolling only for people who have not asked for less motion. */
function scrollBehavior(): ScrollBehavior {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

/**
 * The photos of one piece: a swipeable strip (plain scroll-snap, so it works without scripts), a
 * position counter, thumbnails on a computer, and a zoom dialog. A piece with no photo keeps the
 * same 4:5 space so nothing moves when the page loads.
 */
export function ProductGallery({ name, photos }: { name: string; photos: ShopPhoto[] }) {
  const stripRef = useRef<HTMLUListElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [current, setCurrent] = useState(0);
  const [zoomed, setZoomed] = useState<number | null>(null);
  // Set at the first tap and never cleared, so the loaded dialog stays mounted for later taps.
  const [zoomWanted, setZoomWanted] = useState(false);

  // Tells the browser about the first photo before the page's scripts run (the image is the LCP).
  const first = photos[0];
  if (first) {
    preload(first.src, { as: 'image', imageSrcSet: first.srcSet, imageSizes: PHOTO_SIZES, fetchPriority: 'high' });
  }

  const onScroll = useCallback(() => {
    const strip = stripRef.current;
    if (!strip || strip.clientWidth === 0) return;
    setCurrent(Math.max(0, Math.min(photos.length - 1, Math.round(strip.scrollLeft / strip.clientWidth))));
  }, [photos.length]);

  const showPhoto = (index: number) => {
    const strip = stripRef.current;
    if (!strip) return;
    strip.scrollTo?.({ left: index * strip.clientWidth, behavior: scrollBehavior() });
    setCurrent(index);
  };

  // The photo last shown in the dialog; focus goes back to its button once the dialog has closed.
  const lastZoomed = useRef<number | null>(null);
  useEffect(() => {
    if (zoomed !== null) {
      lastZoomed.current = zoomed;
    } else if (lastZoomed.current !== null) {
      buttons.current[lastZoomed.current]?.focus();
      lastZoomed.current = null;
    }
  }, [zoomed]);

  const closeZoom = () => setZoomed(null);

  const stepZoom = (direction: -1 | 1) =>
    setZoomed((index) => (index === null ? index : (index + direction + photos.length) % photos.length));

  if (photos.length === 0) {
    return (
      <section className={styles.gallery} aria-label={`${name} photos`}>
        <div className={styles.placeholder} role="img" aria-label={`${name} photograph coming soon`}>
          Photograph coming soon
        </div>
      </section>
    );
  }

  return (
    <section className={styles.gallery} aria-label={`${name} photos`}>
      {photos.length > 1 && (
        <div className={styles.thumbs}>
          {photos.map((photo, index) => (
            <button
              key={photo.src}
              type="button"
              className={styles.thumb}
              aria-label={`Show photo ${index + 1} of ${photos.length}`}
              aria-current={index === current ? 'true' : undefined}
              onClick={() => showPhoto(index)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbSrc(photo)} alt="" width={80} height={100} loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      )}
      <div className={styles.stage}>
        <ul className={styles.strip} ref={stripRef} onScroll={onScroll}>
          {photos.map((photo, index) => {
            const alt = photoAlt(name, photo, index, photos.length);
            return (
              <li key={photo.src} className={styles.slide}>
                <button
                  type="button"
                  className={styles.zoomButton}
                  aria-label={`Zoom ${alt}`}
                  ref={(node) => {
                    buttons.current[index] = node;
                  }}
                  // Warm the zoom code as a finger or pointer arrives, so the tap itself is not dead.
                  onPointerEnter={prefetchZoom}
                  onFocus={prefetchZoom}
                  onTouchStart={prefetchZoom}
                  onClick={() => {
                    setZoomWanted(true);
                    setZoomed(index);
                  }}
                >
                  {/* The site serves its own sizes (srcSet) through the public photo route; no image service is used. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.src}
                    srcSet={photo.srcSet}
                    sizes={PHOTO_SIZES}
                    width={photo.width}
                    height={photo.height}
                    alt={alt}
                    loading={index === 0 ? 'eager' : 'lazy'}
                    fetchPriority={index === 0 ? 'high' : undefined}
                    decoding="async"
                  />
                </button>
                {photo.sample && <span className={styles.sample}>Sample</span>}
              </li>
            );
          })}
        </ul>
        {photos.length > 1 && (
          <p className={styles.counter} aria-live="off">
            {`${current + 1} of ${photos.length}`}
          </p>
        )}
      </div>
      {zoomWanted && <PhotoZoom name={name} photos={photos} index={zoomed} onClose={closeZoom} onStep={stepZoom} />}
    </section>
  );
}
