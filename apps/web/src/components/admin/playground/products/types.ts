/**
 * The shape of practice products. It follows the real records, with the same names, so the practice
 * screens can show them with the real screens' parts (see views.ts).
 */
import type { AdminRole, Offer, OfferTargetType, PieceState, ProductState, SavedPrice } from '@argiva/domain';
import type { ChargeOverride, GstSetting, RoundingRule } from '@argiva/pricing';
import type { ProductDetails } from '../../../../lib/product-schema';
import type { CategoryView } from '../../../../server/admin/categories';
import type { SizeListView, TagView } from '../../../../server/admin/lists';
import type { ShopCategory } from '../../../../server/admin/product-reads';

/** Which role the person is trying. */
export type TryAs = AdminRole;

export type PracticeSilver = Omit<CategoryView, 'version' | 'updatedAt'> & {
  /** As the real category's: goes up with every save. Missing reads as 1. */
  version?: number | undefined;
  updatedAt?: string | undefined;
  /** When the rate itself was last saved, so a clash can say that the rate changed. */
  rateAt?: string | undefined;
};
export type PracticeSizeList = Omit<SizeListView, 'version'>;

export interface PracticeSize {
  id: string;
  sizeValueId: string | null;
  quantity: number;
  weightCentigrams: number | null;
  price: SavedPrice | null;
  /** Goes up whenever the saved price changes, so an older request is seen as out of date. */
  priceVersion: number;
  /** As the real records': goes up when the record changes, not with its price. Missing reads as 1. */
  version?: number | undefined;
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
  version?: number | undefined;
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
  /** As the real product's. Practice saved before it was kept reads as 1. */
  version?: number | undefined;
  /** The version at which it was last published, unpublished, archived or restored. */
  stateVersion?: number | undefined;
  /** What an Undo of Archive needs. */
  archivedFrom?: 'draft' | 'published' | undefined;
  archivedAt?: string | undefined;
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
  /** Ties the prices one Manager sent together, with the rates of `rateRequests`. */
  batchId?: string | undefined;
}

/** A new silver rate the practice Manager has asked for, as part of a batch. */
export interface PracticeRateRequest {
  id: string;
  batchId: string;
  silverCategoryId: string;
  /** The category's `version` when asked. */
  baseVersion: number;
  /** The rate saved when asked. */
  before: number;
  ratePaisePerGram: number;
  createdAt: string;
}

/** The offer on a product, size or piece. Saving a new one replaces it; removing keeps the row with no offer, so `version` keeps going up. */
export interface PracticeOffer {
  type: OfferTargetType;
  targetId: string;
  version: number;
  offer: Offer | null;
}

/** An offer (or its removal, `offer: null`) the practice Manager has asked for, waiting for the practice Owner. */
export interface PracticeOfferRequest {
  id: string;
  type: OfferTargetType;
  targetId: string;
  /** The target's offer `version` when asked; 0 when it had none. */
  baseVersion: number;
  before: Offer | null;
  offer: Offer | null;
  createdAt: string;
}

export interface PracticeProducts {
  /** Goes up with every change. */
  revision: number;
  rounding: RoundingRule;
  gst: GstSetting;
  /** Ask on WhatsApp, practised. Practice saved before it existed reads as off with no number. */
  whatsapp: { enabled: boolean; number: string };
  categories: ShopCategory[];
  silver: PracticeSilver[];
  sizeLists: PracticeSizeList[];
  occasions: TagView[];
  styles: TagView[];
  lowStockLimit: number;
  products: PracticeProduct[];
  requests: PracticeRequest[];
  /** A Manager's proposed rates. Practice saved before batches existed reads as none. */
  rateRequests: PracticeRateRequest[];
  /** Practice saved before offers existed has none of these two: they read as empty. */
  offers: PracticeOffer[];
  offerRequests: PracticeOfferRequest[];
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
      /** Prices published together: how they went. */
      publish?: {
        mode: 'applied' | 'requested';
        done: number;
        skipped: { target: { type: 'size' | 'piece'; id: string }; name: string; message: string }[];
      };
      /** Requests decided together: how they went. */
      batch?: { done: number; skipped: { id: string; name: string; message: string }[] };
    }
  | { ok: false; message: string };
