import { getConfig } from '@argiva/config';
import {
  catalogOffers,
  catalogPhotos,
  catalogPieces,
  catalogProductOccasions,
  catalogProductSizes,
  categories,
  changeRequests,
  occasions,
  silverCategories,
  sizeValues,
} from '@argiva/db';
import {
  can,
  canAdd,
  givesSizePriceToPieces,
  indiaDate,
  missingForPublishing,
  stateAfterPricing,
  type ProductState,
  type PublishItem,
  type SavedPrice,
} from '@argiva/domain';
import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import { assembleDetail, getProductsByCategory, RELATED_LIMIT, type CatalogProduct, type ProductDetail } from '../../lib/catalog';
import type { ShopPhoto } from '../../lib/shop-photos';
import type { Viewer } from '../auth/guard';
import { anyPriced, judgeOfferRequest } from './offers';
import { priceContext, type PieceRow, type SizeRow } from './price-target';
import { judgePriceRequest, priceRequestClosed } from './prices';
import { defaultDeps, isId, mayAttempt, refuse, type PricingDeps, type PricingResult } from './pricing-shared';
import { detailsOf, findRow, savedPriceOf, type Row } from './product-reads';
import { goLiveBlockers, type GoLiveBlocker } from './publishing';
import { readFor, type Reader } from './read';

/**
 * One product as a customer would see it, whatever its state: the preview's own read. It only reads.
 * The shop's reads (lib/catalog.ts) keep "published only" and know nothing of this one; the answer
 * here has the same shape as theirs, so it carries no more than a shop page does.
 */

export interface PreviewPage {
  product: ProductDetail;
  /** Published pieces only, as the shop would offer them. */
  related: CatalogProduct[];
  state: ProductState;
  /** Customers see this product now: published, in an active category. */
  customersSee: boolean;
  /** What publishing still asks for, counting only the photos the shop would show. */
  missing: PublishItem[];
  /** Why publishing would refuse it besides `missing`, in the order publishing asks. */
  blockers: GoLiveBlocker[];
  /**
   * A waiting price or offer that approval would accept and that could change this page. When every
   * request is out of date this is false while Approvals still lists them, so never read it as
   * "nothing is waiting". Always false for a role that may not see prices.
   */
  hasWaiting: boolean;
  /** Sample photos were left out, as the live shop leaves them out. */
  samplesLeftOut: boolean;
  practice: false;
}

type Database = PricingDeps['db'];
type ShopRead = Parameters<typeof assembleDetail>;
type Listed = ShopRead[0];
type Parts = ShopRead[1];
type OfferRow = Parts['offers'][number];

/** The rows of one product. Every state of a piece, so that a waiting one can be priced below. */
export async function readRows(db: Reader, row: Row) {
  const sizeIds = db.select({ id: catalogProductSizes.id }).from(catalogProductSizes).where(eq(catalogProductSizes.productId, row.id));
  const pieceIds = db.select({ id: catalogPieces.id }).from(catalogPieces).where(eq(catalogPieces.productId, row.id));
  const [[category], [silver], sizes, pieces, offers, photos, tagged, details] = await Promise.all([
    db.select({ name: categories.name, slug: categories.slug }).from(categories).where(eq(categories.id, row.categoryId)),
    row.silverCategoryId
      ? db
          .select({ purity: silverCategories.purity, purityVerified: silverCategories.purityVerified, finish: silverCategories.finish })
          .from(silverCategories)
          .where(eq(silverCategories.id, row.silverCategoryId))
      : Promise.resolve([]),
    db
      .select({ size: catalogProductSizes, label: sizeValues.label })
      .from(catalogProductSizes)
      .leftJoin(sizeValues, eq(sizeValues.id, catalogProductSizes.sizeValueId))
      .where(eq(catalogProductSizes.productId, row.id))
      .orderBy(asc(sizeValues.position), asc(catalogProductSizes.id)),
    db
      .select()
      .from(catalogPieces)
      .where(eq(catalogPieces.productId, row.id))
      .orderBy(sql`length(${catalogPieces.code})`, asc(catalogPieces.code)),
    db
      .select()
      .from(catalogOffers)
      .where(or(eq(catalogOffers.productId, row.id), inArray(catalogOffers.sizeId, sizeIds), inArray(catalogOffers.pieceId, pieceIds))),
    db
      .select()
      .from(catalogPhotos)
      .where(eq(catalogPhotos.productId, row.id))
      .orderBy(asc(catalogPhotos.position), asc(catalogPhotos.createdAt)),
    db
      .select({ name: occasions.name })
      .from(catalogProductOccasions)
      .innerJoin(occasions, eq(occasions.id, catalogProductOccasions.occasionId))
      .where(and(eq(catalogProductOccasions.productId, row.id), eq(occasions.retired, false)))
      .orderBy(asc(occasions.name)),
    detailsOf(db, row),
  ]);
  const listed: Listed = { product: row, categoryName: category!.name, categorySlug: category!.slug, silver: silver ?? null };
  return { listed, sizes, pieces, offers, photos, occasions: tagged.map((one) => one.name), details };
}

type Rows = Awaited<ReturnType<typeof readRows>>;

export const priceColumnsOf = (price: SavedPrice) => ({
  priceBeforeGstPaise: price.beforeGstPaise,
  priceFinalPaise: price.finalPaise,
  priceHandSet: price.handSet,
  priceInput: price.input,
});

/** A sold or withdrawn piece is not shown, so a price waiting for one changes nothing here. */
const open = (piece: PieceRow) => piece.state === 'waiting_price' || piece.state === 'available';

/**
 * The rows as they would be once every waiting price and offer of this product were approved, oldest
 * first. Each request is put to approval's own test against the rows as the ones before it leave
 * them, and one that approval would refuse is left out. Waiting silver rate and charge requests are
 * not simulated.
 */
async function withWaiting(db: Database, rows: Rows, today: string) {
  const product = rows.listed.product;
  const requests = await db
    .select()
    .from(changeRequests)
    .where(
      and(
        eq(changeRequests.status, 'pending'),
        inArray(changeRequests.targetType, ['size_price', 'piece_price', 'product_offer', 'size_offer', 'piece_offer']),
        inArray(changeRequests.targetId, [product.id, ...rows.sizes.map(({ size }) => size.id), ...rows.pieces.map((piece) => piece.id)]),
      ),
    )
    .orderBy(asc(changeRequests.createdAt), asc(changeRequests.id));

  /** A size price leaves these pieces alone (`takesSizePrice`); one already gone through has its price. */
  const askedFor = new Set(requests.flatMap((request) => (request.targetType === 'piece_price' ? [request.targetId] : [])));
  let context: ReturnType<typeof priceContext> | undefined;
  const contextOf = () => (context ??= priceContext(db, product));
  let sizes = rows.sizes;
  let pieces: PieceRow[] = rows.pieces;
  let offers: OfferRow[] = rows.offers;
  let used = 0;
  /** The size or piece a request is about, as it now stands here. */
  const at = (type: 'size' | 'piece', id: string) => {
    const piece = type === 'piece' ? pieces.find((one) => one.id === id) : null;
    if (piece === undefined) return null;
    const found = sizes.find(({ size }) => size.id === (piece ? piece.sizeId : id));
    return found ? { piece, size: found.size } : null;
  };

  for (const request of requests) {
    const target = request.targetId!;
    if (request.targetType === 'size_price' || request.targetType === 'piece_price') {
      const type = request.targetType === 'size_price' ? 'size' : 'piece';
      const item = at(type, target);
      if (!item || priceRequestClosed(product) || (item.piece && !open(item.piece))) continue;
      const { size, piece } = item;
      const priceVersion = (piece ?? size).priceVersion;
      const { stale, price } = await judgePriceRequest({ type, product, size, piece, priceVersion }, request, contextOf);
      if (stale || !price) continue;
      // As `applyPrice`, price versions included, so that a later request is judged as approval would.
      const priced = <T extends SizeRow | PieceRow>(row: T) => ({ ...row, ...priceColumnsOf(price), priceVersion: row.priceVersion + 1 });
      if (piece) {
        pieces = pieces.map((one) => (one === piece ? { ...priced(one), state: stateAfterPricing(one.state) } : one));
      } else {
        sizes = sizes.map((one) => (one.size === size ? { ...one, size: priced(size) } : one));
        if (givesSizePriceToPieces('size', product)) {
          pieces = pieces.map((one) =>
            one.sizeId === target && one.state === 'waiting_price' && one.priceInput === null && !askedFor.has(one.id)
              ? { ...priced(one), state: 'available' as const }
              : one,
          );
        }
      }
    } else {
      const type = request.targetType === 'product_offer' ? 'product' : request.targetType === 'size_offer' ? 'size' : 'piece';
      const item = type === 'product' ? null : at(type, target);
      if (type !== 'product' && !item) continue;
      const key = `${type}Id` as const;
      const current = offers.find((one) => one[key] === target);
      const version = current?.version ?? 0;
      const { offer, refusal } = await judgeOfferRequest(
        { type, product, piece: item?.piece ?? null, price: item ? savedPriceOf(item.piece ?? item.size) : null },
        version,
        request,
        today,
        () => anyPriced(sizes.map(({ size }) => size), pieces),
      );
      if (refusal) continue;
      offers = offers.filter((one) => one !== current);
      if (offer !== null) {
        offers.push({
          ...(current as OfferRow),
          productId: null,
          sizeId: null,
          pieceId: null,
          [key]: target,
          version: version + 1,
          percentBasisPoints: offer.percentBasisPoints ?? null,
          priceBeforeGstPaise: offer.priceBeforeGstPaise ?? null,
          startsOn: offer.startsOn,
          endsOn: offer.endsOn,
        });
      }
    }
    used += 1;
  }
  return { rows: { ...rows, sizes, pieces, offers }, used };
}

/** Up to four published pieces of the same collection, in the shop's order (see `getProductPage`). */
async function relatedTo(db: Database, row: Row): Promise<CatalogProduct[]> {
  const inStock = (one: CatalogProduct) => Number(one.options.some((option) => option.maxQuantity > 0));
  const addable = (one: CatalogProduct) => Number(one.options.some(canAdd));
  return (await getProductsByCategory(row.categoryId, db))
    .filter((one) => one.id !== row.id)
    .sort(
      (a, b) =>
        inStock(b) - inStock(a) ||
        (b.publishedAt?.getTime() ?? -Infinity) - (a.publishedAt?.getTime() ?? -Infinity) ||
        (a.slug < b.slug ? -1 : 1),
    )
    .slice(0, RELATED_LIMIT * 2)
    .sort((a, b) => addable(b) - addable(a))
    .slice(0, RELATED_LIMIT);
}

/** A draft's photos are refused by the public address, so a preview uses the staff one. */
export function staffPhoto(photo: ShopPhoto): ShopPhoto {
  const staff = (address: string) => `/admin/photo-files${address}`;
  return { ...photo, src: staff(photo.src), srcSet: photo.srcSet.split(', ').map(staff).join(', ') };
}

/**
 * The page for the preview. `waiting` asks for waiting prices and offers; they are read only for a
 * role that may set prices, by the role in the database. Anyone else gets the plain preview, with
 * nothing to say that a price is waiting.
 */
export async function getPreviewPage(
  viewer: Viewer,
  id: string,
  { waiting }: { waiting: boolean },
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<PreviewPage>> {
  if (!mayAttempt(viewer, 'products.view')) return refuse('forbidden');
  if (!isId(id)) return refuse('not_found');
  return readFor<PricingResult<PreviewPage>>(deps, viewer, 'products.view', async (db, role) => {
    const row = await findRow(db, id);
    const [stored, related] = await Promise.all([readRows(db, row), relatedTo(db, row)]);
    const today = indiaDate(deps.now?.() ?? new Date());
    const asked = can(await role, 'products.price') ? await withWaiting(db, stored, today) : null;
    const rows = waiting && asked ? asked.rows : stored;

    const own = stored.photos.filter((photo) => photo.pieceId === null);
    const production = deps.production ?? getConfig().appEnv === 'production';
    const shownPhotos = production ? own.filter((photo) => !photo.sample) : own;
    const parts: Parts = {
      sizes: rows.sizes,
      pieces: rows.pieces.filter((piece) => piece.state === 'available'),
      offers: rows.offers,
      photos: shownPhotos,
      occasions: rows.occasions,
    };
    const detail = assembleDetail(rows.listed, parts, today);
    // What the shop would show: on the live site, a sample photo is no photo.
    const countedPhotos = production ? stored.photos.filter((photo) => !photo.sample) : stored.photos;
    const blockers = await goLiveBlockers(db, row, { ...deps, production });
    return {
      ok: true,
      // The shop lists published products of active categories only.
      customersSee: row.state === 'published' && !blockers.includes('category_off'),
      blockers,
      product: {
        ...detail,
        photo: detail.photo && staffPhoto(detail.photo),
        worn: detail.worn && staffPhoto(detail.worn),
        photos: detail.photos.map(staffPhoto),
      },
      related,
      state: row.state,
      missing: missingForPublishing({
        ...stored.details,
        photos: countedPhotos.map(({ pieceId }) => ({ pieceId })),
        sizes: stored.sizes.map(({ size }) => ({ price: size.priceInput })),
        pieces: stored.pieces.map(({ state }) => ({ state })),
      }),
      hasWaiting: (asked?.used ?? 0) > 0,
      samplesLeftOut: shownPhotos.length < own.length,
      practice: false,
    };
  });
}
