/** What the product page is drawn from. It holds no price for a role that may not set prices. */
import { can, missingForPublishing, structureLocked, type PublishItem } from '@argiva/domain';
import type { ProductDetails } from '../../../server/admin/product-draft';
import type { ProductView } from '../../../server/admin/product-reads';

export interface PageProduct extends Omit<ProductDetails, 'lineOverrides'> {
  /**
   * The product's own charges, as far as the page needs them: whether there are any, and the names it
   * offers to show. No amount of them is sent to the page.
   */
  ownCharges: { any: boolean; added: { id: string; name: string }[]; removed: string[] };
  id: string;
  state: ProductView['state'];
  version: number;
  composition: ProductView['composition'];
  /** Photos of the product itself. */
  photoCount: number;
  sizeCount: number;
  /** In stock, counted by size. */
  quantity: number;
  pieces: { id: string; code: string }[];
  availablePieces: number;
  /** Null when this role is not shown prices. */
  prices: { range: { fromPaise: number; toPaise: number } | null; waiting: number } | null;
  missing: PublishItem[];
  /** "Are the pieces different?" and how the price is set can no longer change. */
  locked: boolean;
  /** This person may not drop charge changes, and the product has some. */
  chargesFixed: boolean;
}

export function toPageProduct(view: ProductView, role: string): PageProduct {
  const { photos, sizes, pieces, pendingPriceRequests, createdAt, updatedAt, lineOverrides, ...product } = view;
  void createdAt;
  void updatedAt;
  const priced = can(role, 'products.price');
  const saved = (view.tracking === 'count' ? sizes : pieces.filter((piece) => piece.state !== 'sold'))
    .flatMap((item) => (item.price ? [item.price.finalPaise] : []));
  return {
    ...product,
    ownCharges: {
      any: lineOverrides.length > 0,
      added: lineOverrides.flatMap((item) => (item.kind === 'add' ? [{ id: item.line.id, name: item.line.name }] : [])),
      removed: lineOverrides.flatMap((item) => (item.kind === 'remove' ? [item.id] : [])),
    },
    photoCount: photos.filter((photo) => !photo.pieceId).length,
    sizeCount: sizes.length,
    quantity: sizes.reduce((sum, size) => sum + size.quantity, 0),
    pieces: pieces.map(({ id, code }) => ({ id, code })),
    availablePieces: pieces.filter((piece) => piece.state === 'available').length,
    prices: priced
      ? {
          range: saved.length ? { fromPaise: Math.min(...saved), toPaise: Math.max(...saved) } : null,
          waiting: pendingPriceRequests.length,
        }
      : null,
    missing: missingForPublishing({ ...view }),
    locked: structureLocked(view.state, pieces.length, sizes.some((size) => size.quantity > 0 || size.price !== null)),
    chargesFixed: !priced && (view.lineOverrides.length > 0 || pieces.some((piece) => piece.lineOverrides.length > 0)),
  };
}
