/**
 * Practice's addresses. The screens speak of the real admin's; practice keeps the same words after
 * "#" on its own page, so that Back, a reload and a new tab work and nothing real is ever opened.
 */
import type { PhotoUrls } from './photo-urls';

const PAGE = '/admin/playground?tab=products';

export const hrefOf = (address: string): string => `${PAGE}#${address.replace(/^\/admin/, '')}`;

/** Null for a hash that is not one of practice's, such as a jump within the page. */
export const addressOfHash = (hash: string): string | null => (hash.startsWith('#/') ? `/admin${hash.slice(1)}` : null);

export type Route =
  | { at: 'list' | 'add'; params: Record<string, string[]> }
  | { at: 'product'; id: string; piece: string | undefined }
  /** The offers and charges of a product. */
  | { at: 'price'; id: string }
  | { at: 'prices'; part: 'rate' | 'many' | 'offers' }
  | { at: 'lists' | 'values' | 'approvals' };

export function routeOf(address: string): Route {
  const url = new URL(address, 'http://practice.invalid'); // allow-hardcoded: only to read the address's parts
  const [, , section, id, part] = url.pathname.split('/');
  const params: Record<string, string[]> = {};
  for (const key of new Set(url.searchParams.keys())) params[key] = url.searchParams.getAll(key);
  if (section === 'products') {
    if (!id) return { at: 'list', params };
    if (id === 'new') return { at: 'add', params };
    if (part === 'price') return { at: 'price', id: decodeURIComponent(id) };
    return { at: 'product', id: decodeURIComponent(id), piece: params.piece?.[0] };
  }
  if (section === 'prices') {
    const tab = url.searchParams.get('tab');
    return { at: 'prices', part: tab === 'many' || tab === 'offers' ? tab : 'rate' };
  }
  if (section === 'lists' || section === 'approvals') return { at: section };
  // "Sent for approval" leads to the real admin's Today, where what waits is listed.
  if (!section) return { at: 'approvals' };
  // The real admin's Categories are where silver and settings are.
  return { at: 'values' };
}

/** A practice tab the preview opened reads this page's pictures through here: they are never stored. */
export type PhotoWindow = Window & { argivaPracticePhotos?: Pick<PhotoUrls, 'get'> };

export function shownUrls(urls: PhotoUrls): () => void {
  (window as PhotoWindow).argivaPracticePhotos = urls;
  return () => void delete (window as PhotoWindow).argivaPracticePhotos;
}
