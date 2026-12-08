/** The words shown for stored product values. */
import type { PieceState, PricingMethod, ProductState, Tracking } from '@argiva/domain';

export const TRACKING_LABELS: Record<Tracking, string> = { piece: 'By piece', count: 'By count' };

export const METHOD_LABELS: Record<PricingMethod, string> = { piece_rate: 'Piece rate', calculator: 'Calculator' };

export const STATE_LABELS: Record<ProductState, string> = { draft: 'Draft', published: 'Published', archived: 'Archived' };

export const PIECE_STATE_LABELS: Record<PieceState, string> = {
  waiting_price: 'Waiting for a price',
  available: 'Available',
  sold: 'Sold',
  withdrawn: 'Withdrawn',
};

export const sizeName = (label: string | null): string => (label === null ? 'One size' : `Size ${label}`);
