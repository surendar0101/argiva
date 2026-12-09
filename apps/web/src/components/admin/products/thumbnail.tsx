import type { ShownPhoto } from '../../../lib/photo-files';
import own from './products.module.css';

/** The main photo beside a product's name, so it is not read out again. */
export function ProductThumbnail({ photo }: { photo: ShownPhoto | null | undefined }) {
  if (!photo) return null;
  // The staff-only route already serves a small size; Next's optimiser could not sign in to it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={own.thumbnail} src={photo.src} width={photo.width} height={photo.height} alt="" loading="lazy" />;
}
