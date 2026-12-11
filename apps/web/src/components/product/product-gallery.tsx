import type { ShopPhoto } from '../../lib/shop-photos';
import styles from './product-gallery.module.css';

export function ProductGallery({ name, photos }: { name: string; photos: ShopPhoto[] }) {
  return (
    <section className={styles.gallery} aria-label={`${name} images`}>
      {photos.length === 0 ? (
        <div
          className={styles.placeholder}
          role="img"
          aria-label={`${name} photograph coming soon`}
        >
          Photograph coming soon
        </div>
      ) : (
        photos.map((photo, index) => (
          <figure key={photo.src} className={styles.photo}>
            {/* The site serves its own sizes (srcSet) through the public photo route; no image service is used. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.src}
              srcSet={photo.srcSet}
              sizes="(min-width: 60rem) 50vw, 100vw"
              width={photo.width}
              height={photo.height}
              alt={photo.alt}
              loading={index === 0 ? 'eager' : 'lazy'}
              decoding="async"
            />
            {photo.sample && <figcaption className={styles.sample}>Sample</figcaption>}
          </figure>
        ))
      )}
    </section>
  );
}
