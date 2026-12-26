/**
 * The rows of the Prices screens in practice: the saved prices that are out of date, and the
 * piece-rate prices that can be changed together. Worked out as the real service does
 * (server/admin/price-review.ts), from practice data, for the same tables.
 */
import { reviewPrice, type SavedPrice } from '@argiva/domain';
import { calculatePrice } from '@argiva/pricing';
import { explainPrice } from '../../../../lib/product-charges';
import type { PieceRateRow, ReviewRow } from '../../../../server/admin/price-review';
import { inputFor, missingFor, targetLabel, type Target } from './pricing';
import type { PracticeProducts } from './types';

/** The pieces that are for sale: a sold or withdrawn piece keeps its price and is left out. */
const FOR_SALE = ['waiting_price', 'available'];

/** Every priced size and for-sale piece of a product that is not archived, in a fixed order. */
function pricedTargets(state: PracticeProducts): (Target & { price: SavedPrice; label: string })[] {
  const items: (Target & { price: SavedPrice; label: string })[] = [];
  for (const product of state.products) {
    if (product.state === 'archived') continue;
    for (const size of product.sizes) {
      // A calculator product tracked by piece is priced piece by piece, never by size.
      if (!size.price || (product.method === 'calculator' && product.tracking === 'piece')) continue;
      const target: Target = { type: 'size', product, size, piece: null, own: size };
      items.push({ ...target, price: size.price, label: targetLabel(state, target) });
    }
    for (const piece of product.pieces) {
      if (!piece.price || !FOR_SALE.includes(piece.state)) continue;
      const size = product.sizes.find((one) => one.id === piece.sizeId)!;
      const target: Target = { type: 'piece', product, size, piece, own: piece };
      items.push({ ...target, price: piece.price, label: targetLabel(state, target) });
    }
  }
  return items.sort(
    (a, b) =>
      a.product.name.toLowerCase().localeCompare(b.product.name.toLowerCase()) ||
      a.product.code.localeCompare(b.product.code) ||
      Number(a.type === 'piece') - Number(b.type === 'piece') ||
      a.label.localeCompare(b.label, undefined, { numeric: true }),
  );
}

const base = ({ type, own, product, label }: Target & { label: string }) => ({
  target: { type, id: own.id },
  expectedVersion: own.priceVersion,
  productId: product.id,
  productName: product.name,
  productCode: product.code,
  label,
  shopCategoryId: product.categoryId,
});

/** The saved prices that differ from what they would be today. */
export function reviewRows(state: PracticeProducts): ReviewRow[] {
  const rows: ReviewRow[] = [];
  for (const item of pricedTargets(state)) {
    const { product, price, own } = item;
    const waitingRequest = state.requests.some((request) => request.targetId === own.id);
    // For piece rate the saved price before GST is the typed price.
    const reviewed = reviewPrice(price, inputFor(state, item, product.method === 'piece_rate' ? price.beforeGstPaise : undefined));
    if (!reviewed.listed) continue;
    rows.push({
      ...base(item),
      silverCategoryId: product.silverCategoryId ?? null,
      method: product.method,
      now: price,
      // The calculator's reason is put in plain words, as when suggesting a price.
      calculated: product.method === 'calculator' ? explainPrice(calculatePrice(inputFor(state, item)), missingFor(state, item)) : reviewed.calculated,
      kept: reviewed.kept,
      handSet: reviewed.handSet,
      // Publishing the defaults must not quietly replace somebody's waiting request.
      selected: reviewed.selected && !waitingRequest,
      waitingRequest,
    });
  }
  return rows;
}

/** The saved prices of piece-rate products, which can be changed in bulk. */
export function pieceRateRows(state: PracticeProducts): PieceRateRow[] {
  return pricedTargets(state)
    .filter((item) => item.product.method === 'piece_rate')
    .map((item) => ({ ...base(item), now: item.price, waitingRequest: state.requests.some((request) => request.targetId === item.own.id) }));
}
