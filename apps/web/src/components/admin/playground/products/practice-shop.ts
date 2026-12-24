/**
 * A practice product as the shop's page takes it, by the shop's own rules for options and prices
 * (`shopOptions`, `shopPrice`). Only what a shopper would see: pieces that are available.
 */
import { can, hasOffer, indiaDate, missingForPublishing, shopOptions, shopPrice, type OfferTargetType, type ShopRow } from '@argiva/domain';
import type { ProductDetail } from '../../../../lib/catalog';
import type { Facts } from '../../../../modules/products/preview/facts';
import { offerOf } from './offer-actions';
import type { PhotoUrls } from './photo-urls';
import type { PracticeProducts, TryAs } from './types';
import { practiceView } from './views';

const PHOTO = { width: 400, height: 300 };

export function practiceShop(
  state: PracticeProducts,
  productId: string,
  { waiting, role, urls, now = new Date() }: { waiting: boolean; role: TryAs; urls?: Pick<PhotoUrls, 'get'> | undefined; now?: Date },
): ProductDetail | null {
  const view = practiceView(state, productId);
  if (!view) return null;
  const offer = (type: OfferTargetType, id: string) => {
    const found = offerOf(state, type, id)?.offer ?? null;
    return hasOffer(found) ? found : null;
  };
  // With waiting prices on, a price waiting for the Owner stands where the saved one does.
  const asked = new Map(waiting && can(role, 'products.price') ? state.requests.map((one) => [one.targetId, one.price]) : []);
  const showWeight = view.shownFields.weight;
  const row: ShopRow = {
    tracking: view.tracking,
    showWeight,
    offer: offer('product', view.id),
    sizes: view.sizes.map((size) => ({ ...size, price: asked.get(size.id) ?? size.price, offer: offer('size', size.id) })),
    pieces: view.pieces.map((piece) => ({
      ...piece,
      price: asked.get(piece.id) ?? piece.price,
      // A price waiting on a piece would make it available once approved.
      state: asked.has(piece.id) && piece.state === 'waiting_price' ? ('available' as const) : piece.state,
      offer: offer('piece', piece.id),
    })),
  };
  const options = shopOptions(row, indiaDate(now));
  const weights = [...new Set(options.map((option) => option.weightCentigrams))];
  const category = state.categories.find((one) => one.id === view.categoryId)!;
  const slug = view.code.toLowerCase();
  const photos = view.photos.flatMap((photo) => {
    const src = photo.pieceId ? undefined : urls?.get(photo.id);
    return src ? [{ src, srcSet: `${src} ${PHOTO.width}w`, ...PHOTO, alt: photo.alt, sample: false }] : [];
  });
  const categorySlug = category.id;
  return {
    id: view.id,
    name: view.name || 'Name missing',
    slug,
    price: shopPrice(options),
    options,
    ...view.composition,
    weightCentigrams: weights.length === 1 ? (weights[0] ?? null) : null,
    soldAsPair: view.soldAsPair,
    photo: photos[0] ?? null,
    worn: photos[1] ?? null,
    categorySlug,
    categoryName: category.name,
    sample: false,
    publishedAt: null,
    occasions: state.occasions.filter((one) => !one.retired && view.occasionIds.includes(one.id)).map((one) => one.name),
    description: view.description ?? '',
    careInstructions: view.careInstructions,
    returnEligibility: view.returnEligibility,
    dimensions: view.dimensions,
    searchTitle: view.searchTitle,
    metaDescription: view.searchDescription,
    category: { name: category.name, slug: categorySlug },
    photos,
  };
}

/** What the preview's band says about a practice product. */
export function practiceFacts(state: PracticeProducts, productId: string, role: TryAs): Facts | null {
  const view = practiceView(state, productId);
  if (!view) return null;
  const category = state.categories.find((one) => one.id === view.categoryId)!;
  return {
    state: view.state,
    customersSee: view.state === 'published' && category.active,
    missing: missingForPublishing(view),
    blockers: [],
    hasWaiting: can(role, 'products.price') && view.pendingPriceRequests.length > 0,
    samplesLeftOut: false,
  };
}
