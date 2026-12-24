/** What the product page is drawn from. It holds no price for a role that may not set prices. */
import { can, missingForPublishing, structureLocked, type PublishItem } from '@argiva/domain';
import { priceMark } from '../../../lib/price-mark';
import type { ProductDetails } from '../../../server/admin/product-draft';
import type { ProductView } from '../../../server/admin/product-reads';
import type { GoLiveBlocker } from '../../../server/admin/publishing';

/** A saved price as the page shows it. */
export interface PagePrice {
  finalPaise: number;
  beforeGstPaise: number;
  gst: boolean;
}

interface Priceable {
  id: string;
  version: number;
  priceVersion: number;
  weightCentigrams: number | null;
  /** Said to everyone, as it decides what may be changed; the amounts below are not. */
  priced: boolean;
  price: PagePrice | null;
  /** A price waiting for the Owner; its amount is null if it cannot be read. */
  waiting: { paise: number | null } | null;
}

export interface PageSize extends Priceable {
  sizeValueId: string | null;
  label: string | null;
  quantity: number;
}

export interface PagePiece extends Priceable {
  code: string;
  sizeId: string;
  state: ProductView['pieces'][number]['state'];
}

export interface PageProduct extends Omit<ProductDetails, 'lineOverrides'> {
  /**
   * The product's own charges, as far as the page needs them: whether there are any, and the names it
   * offers to show. No amount of them is sent to the page.
   */
  ownCharges: { any: boolean; added: { id: string; name: string }[]; removed: string[] };
  id: string;
  state: ProductView['state'];
  version: number;
  publishedAt?: Date | null | undefined;
  composition: ProductView['composition'];
  /** The product's photos and its pieces', the main one first. */
  photos: ProductView['photos'];
  /** Photos of the product itself. */
  photoCount: number;
  sizeCount: number;
  /** In stock, counted by size. */
  quantity: number;
  sizes: PageSize[];
  pieces: PagePiece[];
  availablePieces: number;
  /** Null when this role is not shown prices. */
  prices: { range: { fromPaise: number; toPaise: number } | null; waiting: number } | null;
  /** The `priceMark` of the prices shown, for Publish to match. */
  priceMark: string;
  missing: PublishItem[];
  /** Why the server would refuse to put it on sale, besides what is missing. */
  blockers: GoLiveBlocker[];
  /** "Are the pieces different?" and how the price is set can no longer change. */
  locked: boolean;
  /** This person may not drop charge changes, and the product has some. */
  chargesFixed: boolean;
}

export function toPageProduct(view: ProductView, role: string, blockers: GoLiveBlocker[] = []): PageProduct {
  const { photos, sizes, pieces, pendingPriceRequests, createdAt, updatedAt, lineOverrides, ...product } = view;
  void createdAt;
  void updatedAt;
  const priced = can(role, 'products.price');
  const saved = (view.tracking === 'count' ? sizes : pieces.filter((piece) => piece.state !== 'sold'))
    .flatMap((item) => (item.price ? [item.price.finalPaise] : []));
  const priceable = (item: ProductView['sizes'][number] | ProductView['pieces'][number]): Priceable => {
    const waiting = priced ? pendingPriceRequests.find((request) => request.targetId === item.id) : undefined;
    return {
      id: item.id,
      version: item.version,
      priceVersion: item.priceVersion,
      weightCentigrams: item.weightCentigrams,
      priced: item.price !== null,
      price:
        priced && item.price
          ? { finalPaise: item.price.finalPaise, beforeGstPaise: item.price.beforeGstPaise, gst: item.price.input.gst.enabled }
          : null,
      waiting: waiting ? { paise: waiting.price?.finalPaise ?? null } : null,
    };
  };
  return {
    ...product,
    photos,
    ownCharges: {
      any: lineOverrides.length > 0,
      added: lineOverrides.flatMap((item) => (item.kind === 'add' ? [{ id: item.line.id, name: item.line.name }] : [])),
      removed: lineOverrides.flatMap((item) => (item.kind === 'remove' ? [item.id] : [])),
    },
    photoCount: photos.filter((photo) => !photo.pieceId).length,
    sizeCount: sizes.length,
    quantity: sizes.reduce((sum, size) => sum + size.quantity, 0),
    sizes: sizes.map((size) => ({ ...priceable(size), sizeValueId: size.sizeValueId, label: size.label, quantity: size.quantity })),
    pieces: pieces.map((piece) => ({ ...priceable(piece), code: piece.code, sizeId: piece.sizeId, state: piece.state })),
    availablePieces: pieces.filter((piece) => piece.state === 'available').length,
    prices: priced
      ? {
          range: saved.length ? { fromPaise: Math.min(...saved), toPaise: Math.max(...saved) } : null,
          waiting: pendingPriceRequests.length,
        }
      : null,
    priceMark: priceMark([...sizes, ...pieces].map((item) => ({ ...item, priced: item.price !== null }))),
    missing: missingForPublishing({ ...view }),
    blockers,
    locked: structureLocked(view.state, pieces.length, sizes.some((size) => size.quantity > 0 || size.price !== null)),
    chargesFixed: !priced && (view.lineOverrides.length > 0 || pieces.some((piece) => piece.lineOverrides.length > 0)),
  };
}
