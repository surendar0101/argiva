/**
 * The shape of practice products. It follows the real records, with the same names, so the practice
 * screens can show them with the real screens' parts (see views.ts).
 */
import type { AdminRole, PieceState, ProductState, SavedPrice } from '@argiva/domain';
import type { ChargeOverride, GstSetting, RoundingRule } from '@argiva/pricing';
import type { ProductDetails } from '../../../../lib/product-schema';
import type { CategoryView } from '../../../../server/admin/categories';
import type { SizeListView, TagView } from '../../../../server/admin/lists';
import type { ShopCategory } from '../../../../server/admin/product-reads';

/** Which role the person is trying. */
export type TryAs = AdminRole;

export type PracticeSilver = Omit<CategoryView, 'version' | 'updatedAt'>;
export type PracticeSizeList = Omit<SizeListView, 'version'>;

export interface PracticeSize {
  id: string;
  sizeValueId: string | null;
  quantity: number;
  weightCentigrams: number | null;
  price: SavedPrice | null;
  /** Goes up whenever the saved price changes, so an older request is seen as out of date. */
  priceVersion: number;
}

export interface PracticePiece {
  id: string;
  sizeId: string;
  code: string;
  weightCentigrams: number | null;
  state: PieceState;
  lineOverrides: ChargeOverride[];
  price: SavedPrice | null;
  priceVersion: number;
}

/**
 * A practice photo. Only its place and description are kept: the picture itself is shown from the
 * device while the page is open (see photo-urls.ts) and is never uploaded or stored.
 */
export interface PracticePhoto {
  id: string;
  /** Null for a photo of the product itself. */
  pieceId: string | null;
  alt: string;
}

export interface PracticeProduct extends ProductDetails {
  id: string;
  state: ProductState;
  /** Where the next piece code is looked for, so codes are not used again. */
  nextPieceNumber: number;
  createdAt: string;
  updatedAt: string;
  sizes: PracticeSize[];
  pieces: PracticePiece[];
  /** In order within the product, and within each piece. */
  photos: PracticePhoto[];
}

/** A price the practice Manager has asked for, waiting for the practice Owner. */
export interface PracticeRequest {
  id: string;
  productId: string;
  type: 'size' | 'piece';
  targetId: string;
  /** The target's `priceVersion` when asked. */
  baseVersion: number;
  before: SavedPrice | null;
  price: SavedPrice;
  /** What the price was worked out from. */
  basisKey: string;
  createdAt: string;
}

export interface PracticeProducts {
  /** Goes up with every change. */
  revision: number;
  rounding: RoundingRule;
  gst: GstSetting;
  categories: ShopCategory[];
  silver: PracticeSilver[];
  sizeLists: PracticeSizeList[];
  occasions: TagView[];
  styles: TagView[];
  lowStockLimit: number;
  products: PracticeProduct[];
  requests: PracticeRequest[];
}

/** What every action answers. A refused action changes nothing. */
export type Outcome =
  | {
      ok: true;
      state: PracticeProducts;
      /** What was made, if something was. */
      id?: string;
      /** For a price: saved at once, sent to the Owner, or a request taken back. */
      status?: 'applied' | 'requested' | 'withdrawn';
      /** The codes of added pieces. */
      codes?: string[];
    }
  | { ok: false; message: string };
