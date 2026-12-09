/**
 * What a product needs before it can be published, and must not lose while it is. The admin server
 * and the practice area both use these.
 */
import type { FinishType, PurityGrade } from './composition';
import type { PieceState, PricingMethod, Tracking } from './products';

export type PublishItem = 'name' | 'code' | 'category' | 'photo' | 'silver' | 'description' | 'care' | 'priced_stock';

export interface PublishView {
  name: string | null;
  code: string | null;
  categoryId: string | null;
  tracking: Tracking;
  method: PricingMethod;
  /** A calculator product's silver label comes from this category. */
  silverCategoryId: string | null;
  /** A piece-rate product's silver label comes from these. */
  purity: PurityGrade | null;
  finish: FinishType | null;
  description: string | null;
  careInstructions: string | null;
  /** All of them; a piece's photos do not count. */
  photos: readonly { pieceId: string | null }[];
  /** `price` is the saved (approved) one, or null. */
  sizes: readonly { price: unknown }[];
  pieces: readonly { state: PieceState }[];
}

const filled = (text: string | null) => Boolean(text?.trim());

/** In this order. Each says whether the product has the item. */
const REQUIRED: readonly [PublishItem, (product: PublishView) => boolean][] = [
  ['name', (p) => filled(p.name)],
  ['code', (p) => filled(p.code)],
  ['category', (p) => filled(p.categoryId)],
  ['photo', (p) => p.photos.some((photo) => !photo.pieceId)],
  ['silver', (p) => (p.method === 'calculator' ? filled(p.silverCategoryId) : Boolean(p.purity && p.finish))],
  ['description', (p) => filled(p.description)],
  ['care', (p) => filled(p.careInstructions)],
  // By count a price is enough (the quantity may be 0); by piece an available piece, which has one.
  [
    'priced_stock',
    (p) => (p.tracking === 'count' ? p.sizes.some((size) => Boolean(size.price)) : p.pieces.some((piece) => piece.state === 'available')),
  ],
];

export const missingForPublishing = (product: PublishView): PublishItem[] =>
  REQUIRED.filter(([, has]) => !has(product)).map(([item]) => item);

/**
 * What a change would take from a published product, which it must be unpublished for. Losing a
 * price or stock is allowed: the product then shows as unavailable.
 */
export function lostForPublishing(before: PublishView, after: PublishView): PublishItem[] {
  const already = new Set(missingForPublishing(before));
  return missingForPublishing(after).filter((item) => item !== 'priced_stock' && !already.has(item));
}
