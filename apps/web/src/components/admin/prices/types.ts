/**
 * What the price screens are given. They match what the server sends, but the screens import nothing
 * from the server, so Practice can give them rows of its own.
 */
import type { SavedPrice } from '@argiva/domain';
import type { PriceResult } from '@argiva/pricing';

export interface PriceTargetView {
  type: 'size' | 'piece';
  id: string;
}

interface RowBase {
  target: PriceTargetView;
  /** The price version the person is looking at; sent back so a price changed meanwhile is skipped. */
  expectedVersion: number;
  productName: string;
  productCode: string;
  /** "Size 12", "One size" or "Piece KADA-3". */
  label: string;
  shopCategoryId: string | null;
}

export interface ReviewRowView extends RowBase {
  silverCategoryId: string | null;
  now: SavedPrice;
  /** What today's settings give. */
  calculated: PriceResult;
  /** A typed price worked out with today's settings; null for a calculated price. */
  kept: PriceResult | null;
  handSet: boolean;
  /** Ticked at first. */
  selected: boolean;
  /** A request for this price is waiting for the Owner. */
  waitingRequest: boolean;
}

export interface PieceRateRowView extends RowBase {
  now: SavedPrice;
  /** A request for this price is waiting for the Owner. */
  waitingRequest: boolean;
}

/** One price to publish: only what the person decided and saw. The server works out every price again. */
export interface PublishRowInput {
  target: PriceTargetView;
  expectedVersion: number;
  expectedFinalPaise: number;
  typedPricePaise?: number;
}

export interface CategoryChoice {
  id: string;
  name: string;
}

/** The most prices published together. */
export const MAX_PUBLISH = 200;

export const keyOf = (target: PriceTargetView) => `${target.type}:${target.id}`;
