/**
 * The product list's rows, counts and code lookup from practice data, as server/admin/product-list.ts
 * answers them from the database. Where a rule is shared (needs price, low stock, offers, what is
 * missing) the same function is asked.
 */
import {
  can,
  hasLowStock,
  hasOffer,
  indiaDate,
  isWaitingForPrice,
  missingForPublishing,
  type Offer,
  type OfferTargetType,
} from '@argiva/domain';
import { lower, offerOfRow, type Item } from '../../../../lib/list-offer';
import type { ListChip, ListQuery, ListRow } from '../../../../server/admin/product-list';
import { offerOf } from './offer-actions';
import type { PhotoUrls } from './photo-urls';
import type { PracticeProduct, PracticeProducts, TryAs } from './types';

const CHIPS: ListChip[] = ['all', 'draft', 'needs_price', 'waiting', 'low_stock', 'on_offer', 'live', 'archived'];
const THUMBNAIL = 400;

const offerIn = (state: PracticeProducts, type: OfferTargetType, id: string): Offer | null => {
  const offer = offerOf(state, type, id)?.offer ?? null;
  return hasOffer(offer) ? offer : null;
};

function rowOf(state: PracticeProducts, product: PracticeProduct, role: TryAs, urls: PhotoUrls | undefined, today: string) {
  const byPiece = product.tracking === 'piece';
  const forSale = byPiece ? product.pieces.filter((one) => one.state === 'available' || one.state === 'waiting_price') : product.sizes;
  const items: Item[] = forSale.map((one) => ({
    price: one.price,
    offers: {
      product: offerIn(state, 'product', product.id),
      size: offerIn(state, 'size', 'sizeId' in one ? one.sizeId : one.id),
      piece: 'sizeId' in one ? offerIn(state, 'piece', one.id) : null,
    },
  }));
  const archived = product.state === 'archived';
  const pieceStates = product.pieces.map((piece) => piece.state);
  const quantities = product.sizes.map((size) => size.quantity);
  const limit = product.lowStockLimit ?? state.lowStockLimit;
  const asked = can(role, 'products.price') && !archived ? state.requests.filter((one) => one.productId === product.id) : [];
  const prices = items.flatMap((item) => (item.price ? [item.price.finalPaise] : []));
  const main = product.photos.find((photo) => !photo.pieceId);
  const low = hasLowStock({ state: product.state, tracking: product.tracking, limit, quantities, pieceStates });
  const row: ListRow = {
    id: product.id,
    code: product.code,
    name: product.name,
    categoryName: state.categories.find((one) => one.id === product.categoryId)?.name ?? '',
    state: product.state,
    needsPrice: !archived && isWaitingForPrice(product.tracking, product.sizes.map((size) => size.price !== null), pieceStates),
    waiting: asked.length > 0,
    waitingPaise: asked.length ? Math.min(...asked.map((one) => one.price.finalPaise)) : null,
    // In practice one Manager asks, so what waits is the Manager's own.
    waitingMine: role === 'manager' && asked.length > 0,
    sentBack: false,
    price: prices.length ? { fromPaise: Math.min(...prices), toPaise: Math.max(...prices) } : null,
    offer: archived ? null : offerOfRow(items, today),
    stock: {
      count: byPiece ? pieceStates.filter((one) => one === 'available').length : quantities.reduce((sum, one) => sum + one, 0),
      pieces: byPiece,
      low,
    },
    missing: missingForPublishing(product),
    // A photo no longer held shows as a row without one.
    photo: main && urls?.get(main.id) ? { id: main.id, alt: main.alt, src: urls.get(main.id), width: THUMBNAIL, height: THUMBNAIL } : null,
    changedAt: new Date(product.updatedAt),
    changedBy: null,
  };
  return { product, row, onOffer: !archived && items.some((item) => lower(item, today)) };
}

type Built = ReturnType<typeof rowOf>;

const IN: Record<ListChip, (one: Built) => boolean> = {
  all: (one) => one.row.state !== 'archived',
  draft: (one) => one.row.state === 'draft',
  live: (one) => one.row.state === 'published',
  archived: (one) => one.row.state === 'archived',
  needs_price: (one) => one.row.needsPrice,
  waiting: (one) => one.row.waiting,
  low_stock: (one) => one.row.stock.low,
  on_offer: (one) => one.onOffer,
};

/** 0 for the exact code of a product or piece, 1 for a code that starts with the text, 2 for the rest, null for no match. */
function rank({ product }: Built, q: string): number | null {
  const wanted = q.toLowerCase();
  const codes = [product.code, ...product.pieces.map((piece) => piece.code)].map((code) => code.toLowerCase());
  if (codes.includes(wanted)) return 0;
  if (codes.some((code) => code.startsWith(wanted))) return 1;
  return product.name.toLowerCase().includes(wanted) || codes[0]!.includes(wanted) ? 2 : null;
}

/** The products of this search and these filters, whatever the chip. */
function matching(state: PracticeProducts, query: ListQuery, role: TryAs, urls: PhotoUrls | undefined, now: Date) {
  const today = indiaDate(now);
  return state.products
    .filter((product) => {
      const silver = state.silver.find((one) => one.id === product.silverCategoryId);
      const purity = silver?.purity ?? product.purity;
      const finish = silver?.finish ?? product.finish;
      return (
        (!query.categoryIds.length || query.categoryIds.includes(product.categoryId)) &&
        (!query.silver.length || query.silver.some((one) => one.purity === purity && one.finish === finish)) &&
        (!query.method || product.method === query.method) &&
        (!query.noPhoto || !product.photos.some((photo) => !photo.pieceId))
      );
    })
    .map((product) => rowOf(state, product, role, urls, today))
    .flatMap((built) => {
      const found = query.q ? rank(built, query.q) : 2;
      return found === null ? [] : [{ ...built, rank: found }];
    });
}

const name = (one: Built) => one.row.name.toLowerCase();
const price = (one: Built) => one.row.price?.fromPaise ?? Number.MAX_SAFE_INTEGER;
const SORTS: Record<ListQuery['sort'], (a: Built, b: Built) => number> = {
  changed: (a, b) => b.row.changedAt.getTime() - a.row.changedAt.getTime() || name(a).localeCompare(name(b)),
  name: (a, b) => name(a).localeCompare(name(b)),
  price: (a, b) => price(a) - price(b) || name(a).localeCompare(name(b)),
  stock: (a, b) => a.row.stock.count - b.row.stock.count || name(a).localeCompare(name(b)),
};

export interface PracticeListed {
  rows: ListRow[];
  counts: Partial<Record<ListChip, number>>;
}

/** Practice has few products, so the list is never cut into pages. */
export function practiceList(state: PracticeProducts, query: ListQuery, role: TryAs, urls?: PhotoUrls, now: Date = new Date()): PracticeListed {
  const found = matching(state, query, role, urls, now);
  const counts: PracticeListed['counts'] = Object.fromEntries(CHIPS.map((chip) => [chip, found.filter(IN[chip]).length]));
  if (!can(role, 'products.price')) delete counts.waiting;
  const rows = found
    .filter(IN[query.chip])
    .sort((a, b) => a.rank - b.rank || SORTS[query.sort](a, b))
    .map((one) => one.row);
  return { rows, counts };
}

/** As `findPiece`: a whole code only, one not archived first, then a piece code before a product code. */
export function practiceFind(state: PracticeProducts, code: string) {
  const wanted = code.trim().toUpperCase();
  const found = state.products.flatMap((product) => {
    const piece = product.pieces.find((one) => one.code.toUpperCase() === wanted);
    if (!piece && product.code.toUpperCase() !== wanted) return [];
    return [{ productId: product.id, pieceId: piece?.id ?? null, archived: product.state === 'archived' }];
  });
  return found.sort((a, b) => Number(a.archived) - Number(b.archived) || Number(!a.pieceId) - Number(!b.pieceId))[0] ?? null;
}
