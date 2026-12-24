import {
  catalogOffers,
  catalogPhotos,
  catalogPieces,
  catalogProductOccasions,
  catalogProducts,
  catalogProductSizes,
  catalogProductStyles,
  categories,
  changeRequests,
  silverCategories,
  sizeValues,
  stockSettings,
  users,
  type FinishType,
  type PurityGrade,
} from '@argiva/db';
import {
  activeOffer,
  can,
  hasLowStock,
  indiaDate,
  isLowStock,
  isWaitingForPrice,
  offerFromColumns,
  type PieceState,
  type PricingMethod,
  type ProductState,
  type SavedPrice,
  type Tracking,
} from '@argiva/domain';
import type { ChargeOverride } from '@argiva/pricing';
import { and, asc, eq, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { smallPhoto, type ShownPhoto } from '../../lib/photo-files';
import { DEFAULT_LOW_STOCK_LIMIT, MAX_NAME_LENGTH } from '../../lib/pricing-limits';
import type { Viewer } from '../auth/guard';
import {
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  refuse,
  requireActor,
  stop,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';
import type { ProductDetails } from './product-draft';
import { readFor, type Reader } from './read';
import { requestedPrice } from './saved-price';

/**
 * Reading products: one in full, and the list with its filters. Also how a stored row is read, which
 * the changes in products.ts use.
 */

export interface ProductSizeView {
  id: string;
  sizeValueId: string | null;
  /** Null for the one size of a product without a size list. */
  label: string | null;
  quantity: number;
  weightCentigrams: number | null;
  price: SavedPrice | null;
  version: number;
  priceVersion: number;
}

export interface ProductPieceView {
  id: string;
  sizeId: string;
  code: string;
  weightCentigrams: number | null;
  state: PieceState;
  lineOverrides: ChargeOverride[];
  price: SavedPrice | null;
  version: number;
  priceVersion: number;
}

export interface ProductPhotoView extends ShownPhoto {
  /** Null for a photo of the product itself. */
  pieceId: string | null;
}

export interface PendingPriceRequest {
  id: string;
  targetType: 'size_price' | 'piece_price';
  targetId: string;
  /** Null if the stored request cannot be read. */
  price: SavedPrice | null;
  requestedBy: { id: string; name: string };
  createdAt: Date;
}

export interface ProductView extends ProductDetails {
  id: string;
  state: ProductState;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  /** When it went live; null unless published or archived from live. */
  publishedAt?: Date | null;
  /** What the silver is: the product's own record, or its silver category's. */
  composition: { purity: PurityGrade; purityVerified: boolean; finish: FinishType };
  /** The product's own first, then each piece's; within each, the main one first. */
  photos: ProductPhotoView[];
  /** In size list order. */
  sizes: ProductSizeView[];
  pieces: ProductPieceView[];
  /** Prices a Manager has asked for, waiting for the Owner. Empty for a role that may not set prices. */
  pendingPriceRequests: PendingPriceRequest[];
}

export type ProductFilter = 'draft' | 'published' | 'waiting_price' | 'low_stock' | 'archived';

export interface ProductSummary {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  categoryName: string;
  state: ProductState;
  tracking: Tracking;
  method: PricingMethod;
  version: number;
  updatedAt: Date;
  /** A size (by count) or a piece (by piece) has no price yet. */
  waitingPrice: boolean;
  /** See `hasLowStock`: a size (by count) or the available pieces (by piece) at or under the limit. */
  lowStock: boolean;
  /** The limit that applies: the product's own, or else the overall one. */
  stockLimit: number;
  /** Pieces that are available now; none for a product tracked by count. */
  availablePieces: number;
  /** By count, the sizes that make it low, in list order; empty otherwise. */
  lowSizes: { label: string | null; quantity: number }[];
  /** The main photo of the product, if it has one. */
  photo: ShownPhoto | null;
  /** A size or piece has an offer in effect today (see `activeOffer`); an ignored or waiting one does not count. */
  onOffer: boolean;
}


export type Row = typeof catalogProducts.$inferSelect;

export async function findRow(tx: Reader, id: string): Promise<Row> {
  const [row] = await tx.select().from(catalogProducts).where(eq(catalogProducts.id, id));
  if (!row) stop('not_found');
  return row;
}

export async function detailsOf(tx: Reader, row: Row): Promise<ProductDetails> {
  const occasionRows = await tx
    .select({ id: catalogProductOccasions.occasionId })
    .from(catalogProductOccasions)
    .where(eq(catalogProductOccasions.productId, row.id));
  const styleRows = await tx
    .select({ id: catalogProductStyles.styleId })
    .from(catalogProductStyles)
    .where(eq(catalogProductStyles.productId, row.id));
  return {
    name: row.name,
    code: row.code,
    categoryId: row.categoryId,
    tracking: row.tracking,
    method: row.method,
    silverCategoryId: row.silverCategoryId,
    purity: row.purity,
    purityVerified: row.purityVerified,
    finish: row.finish,
    sizeListId: row.sizeListId,
    description: row.description,
    careInstructions: row.careInstructions,
    returnEligibility: row.returnEligibility,
    dimensions: row.dimensions,
    shippingWeightCentigrams: row.shippingWeightCentigrams,
    packageNote: row.packageNote,
    searchTitle: row.searchTitle,
    searchDescription: row.searchDescription,
    soldAsPair: row.soldAsPair,
    lowStockLimit: row.lowStockLimit,
    occasionIds: occasionRows.map((item) => item.id).sort(),
    styleIds: styleRows.map((item) => item.id).sort(),
    lineOverrides: row.lineOverrides,
    shownFields: row.shownFields,
  };
}

type PriceRow = Pick<typeof catalogProductSizes.$inferSelect, 'priceBeforeGstPaise' | 'priceFinalPaise' | 'priceHandSet' | 'priceInput'>;

/** The database keeps the four price columns all set or all empty. */
export const savedPriceOf = (row: PriceRow): SavedPrice | null =>
  row.priceInput === null
    ? null
    : {
        beforeGstPaise: row.priceBeforeGstPaise!,
        finalPaise: row.priceFinalPaise!,
        handSet: row.priceHandSet!,
        input: row.priceInput,
      };

async function pendingPrices(tx: Reader, sizeIds: string[], pieceIds: string[]): Promise<PendingPriceRequest[]> {
  const targets = [
    sizeIds.length ? and(eq(changeRequests.targetType, 'size_price'), inArray(changeRequests.targetId, sizeIds)) : undefined,
    pieceIds.length ? and(eq(changeRequests.targetType, 'piece_price'), inArray(changeRequests.targetId, pieceIds)) : undefined,
  ].filter((target) => target !== undefined);
  if (!targets.length) return [];
  const rows = await tx
    .select({ request: changeRequests, requesterName: users.name })
    .from(changeRequests)
    .innerJoin(users, eq(users.id, changeRequests.requestedBy))
    .where(and(eq(changeRequests.status, 'pending'), or(...targets)))
    .orderBy(asc(changeRequests.createdAt), asc(changeRequests.id));
  return rows.map(({ request, requesterName }) => ({
    id: request.id,
    targetType: request.targetType as PendingPriceRequest['targetType'],
    targetId: request.targetId!,
    price: requestedPrice(request.after),
    requestedBy: { id: request.requestedBy, name: requesterName },
    createdAt: request.createdAt,
  }));
}

export async function getProduct(
  viewer: Viewer,
  id: string,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ product: ProductView }>> {
  if (!mayAttempt(viewer, 'products.view')) return refuse('forbidden');
  if (!isId(id)) return refuse('not_found');
  return readFor<PricingResult<{ product: ProductView }>>(deps, viewer, 'products.view', async (db, role) => {
    // The row first, so that the version handed out is never newer than what is read below it: a
    // save from an older screen is then refused as stale instead of undoing someone's change.
    const row = await findRow(db, id);
    // The database requires a silver category for calculator, and purity and finish for piece rate.
    const readComposition = async (): Promise<ProductView['composition']> => {
      if (!row.silverCategoryId) return { purity: row.purity!, purityVerified: row.purityVerified ?? false, finish: row.finish! };
      const [silver] = await db.select().from(silverCategories).where(eq(silverCategories.id, row.silverCategoryId));
      return { purity: silver!.purity, purityVerified: silver!.purityVerified, finish: silver!.finish };
    };
    const sizesRead = Promise.resolve(
      db
        .select({ size: catalogProductSizes, label: sizeValues.label })
        .from(catalogProductSizes)
        .leftJoin(sizeValues, eq(sizeValues.id, catalogProductSizes.sizeValueId))
        .where(eq(catalogProductSizes.productId, id))
        .orderBy(asc(sizeValues.position), asc(catalogProductSizes.id)),
    );
    // A size and its piece can be added between these two reads: a piece is left out until its size
    // is read too.
    const piecesRead = Promise.all([
      sizesRead,
      db
        .select()
        .from(catalogPieces)
        .where(eq(catalogPieces.productId, id))
        // Shorter codes first, so CODE-10 follows CODE-9.
        .orderBy(sql`length(${catalogPieces.code})`, asc(catalogPieces.code)),
    ]).then(([sizeRows, pieceRows]) => pieceRows.filter((piece) => sizeRows.some(({ size }) => size.id === piece.sizeId)));
    // Waiting prices go only to those who may set prices, by the role in the database. Asked as soon
    // as the sizes and pieces are known.
    const readPending = async () => {
      if (!can(await role, 'products.price')) return [];
      const [sizeRows, pieceRows] = await Promise.all([sizesRead, piecesRead]);
      return pendingPrices(
        db,
        sizeRows.map(({ size }) => size.id),
        pieceRows.map((piece) => piece.id),
      );
    };
    const [details, composition, sizes, pieces, photos, pendingPriceRequests] = await Promise.all([
      detailsOf(db, row),
      readComposition(),
      sizesRead,
      piecesRead,
      db
        .select()
        .from(catalogPhotos)
        .where(eq(catalogPhotos.productId, id))
        // Nulls (the product's own) first.
        .orderBy(sql`${catalogPhotos.pieceId} nulls first`, asc(catalogPhotos.position), asc(catalogPhotos.createdAt)),
      readPending(),
    ]);
    return {
      ok: true,
      product: {
        ...details,
        id: row.id,
        state: row.state,
        version: row.version,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        publishedAt: row.publishedAt,
        composition,
        photos: photos.map((photo) => ({ ...smallPhoto(photo), pieceId: photo.pieceId })),
        sizes: sizes.map(({ size, label }) => ({
          id: size.id,
          sizeValueId: size.sizeValueId,
          label,
          quantity: size.quantity,
          weightCentigrams: size.weightCentigrams,
          price: savedPriceOf(size),
          version: size.version,
          priceVersion: size.priceVersion,
        })),
        pieces: pieces.map((piece) => ({
          id: piece.id,
          sizeId: piece.sizeId,
          code: piece.code,
          weightCentigrams: piece.weightCentigrams,
          state: piece.state,
          lineOverrides: piece.lineOverrides,
          price: savedPriceOf(piece),
          version: piece.version,
          priceVersion: piece.priceVersion,
        })),
        pendingPriceRequests,
      },
    };
  });
}

export interface ShopCategory {
  id: string;
  name: string;
  active: boolean;
}

/** The shop's categories (rings, anklets and so on), in the shop's order. */
export async function listShopCategories(
  viewer: Viewer,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ categories: ShopCategory[] }>> {
  if (!mayAttempt(viewer, 'products.view')) return refuse('forbidden');
  return readFor<PricingResult<{ categories: ShopCategory[] }>>(deps, viewer, 'products.view', async (db) => {
    const rows = await db
      .select({ id: categories.id, name: categories.name, active: categories.isActive })
      .from(categories)
      .orderBy(asc(categories.displayOrder), sql`lower(${categories.name})`);
    return { ok: true, categories: rows };
  });
}

const querySchema = z.object({
  search: z.string().trim().max(MAX_NAME_LENGTH).optional(),
  filter: z.enum(['draft', 'published', 'waiting_price', 'low_stock', 'archived']).optional(),
});

/** Products by name. Archived ones appear only under the `archived` filter. */
export async function listProducts(
  viewer: Viewer,
  query: { search?: string | undefined; filter?: ProductFilter | undefined } = {},
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ products: ProductSummary[] }>> {
  if (!mayAttempt(viewer, 'products.view')) return refuse('forbidden');
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) return refuse('invalid_details');
  const { search, filter } = parsed.data;

  return inTransaction<PricingResult<{ products: ProductSummary[] }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.view');
    // What was typed is looked for as it is, not as a pattern.
    const pattern = search ? `%${search.replace(/[\\%_]/g, '\\$&')}%` : null;
    const rows = await tx
      .select({ product: catalogProducts, categoryName: categories.name })
      .from(catalogProducts)
      .innerJoin(categories, eq(categories.id, catalogProducts.categoryId))
      .where(
        and(
          filter === 'archived' ? eq(catalogProducts.state, 'archived') : ne(catalogProducts.state, 'archived'),
          filter === 'draft' || filter === 'published' ? eq(catalogProducts.state, filter) : undefined,
          pattern ? or(ilike(catalogProducts.name, pattern), ilike(catalogProducts.code, pattern)) : undefined,
        ),
      )
      .orderBy(sql`lower(${catalogProducts.name})`, asc(catalogProducts.code));
    const ids = rows.map((row) => row.product.id);
    const sizes = ids.length
      ? await tx
          .select({ size: catalogProductSizes, label: sizeValues.label })
          .from(catalogProductSizes)
          .leftJoin(sizeValues, eq(sizeValues.id, catalogProductSizes.sizeValueId))
          .where(inArray(catalogProductSizes.productId, ids))
          .orderBy(asc(sizeValues.position), asc(catalogProductSizes.id))
      : [];
    const pieces = ids.length ? await tx.select().from(catalogPieces).where(inArray(catalogPieces.productId, ids)) : [];
    const offers = ids.length
      ? await tx
          .select()
          .from(catalogOffers)
          .where(
            or(
              inArray(catalogOffers.productId, ids),
              inArray(catalogOffers.sizeId, sizes.map(({ size }) => size.id)),
              inArray(catalogOffers.pieceId, pieces.map((piece) => piece.id)),
            ),
          )
      : [];
    const offerOf = (key: 'productId' | 'sizeId' | 'pieceId', id: string) => {
      const row = offers.find((one) => one[key] === id);
      return row ? offerFromColumns(row) : null;
    };
    const today = indiaDate(deps.now?.() ?? new Date());
    const mainPhotos = new Map<string, ShownPhoto>();
    if (ids.length) {
      const own = await tx
        .select()
        .from(catalogPhotos)
        .where(and(inArray(catalogPhotos.productId, ids), isNull(catalogPhotos.pieceId)))
        .orderBy(asc(catalogPhotos.position), asc(catalogPhotos.createdAt));
      for (const photo of own) if (!mainPhotos.has(photo.productId)) mainPhotos.set(photo.productId, smallPhoto(photo));
    }
    const [settings] = await tx.select().from(stockSettings);
    const overallLimit = settings?.lowStockLimit ?? DEFAULT_LOW_STOCK_LIMIT;

    const products = rows.map(({ product, categoryName }): ProductSummary => {
      const limit = product.lowStockLimit ?? overallLimit;
      const ownSizes = sizes.filter(({ size }) => size.productId === product.id);
      const ownPieces = pieces.filter((piece) => piece.productId === product.id);
      const byPiece = product.tracking === 'piece';
      const lowStock = hasLowStock({
        state: product.state,
        tracking: product.tracking,
        limit,
        quantities: ownSizes.map(({ size }) => size.quantity),
        pieceStates: ownPieces.map((piece) => piece.state),
      });
      return {
        id: product.id,
        code: product.code,
        name: product.name,
        categoryId: product.categoryId,
        categoryName,
        state: product.state,
        tracking: product.tracking,
        method: product.method,
        version: product.version,
        updatedAt: product.updatedAt,
        waitingPrice: isWaitingForPrice(
          product.tracking,
          ownSizes.map(({ size }) => size.priceInput !== null),
          ownPieces.map((piece) => piece.state),
        ),
        lowStock,
        stockLimit: limit,
        availablePieces: ownPieces.filter((piece) => piece.state === 'available').length,
        lowSizes:
          lowStock && !byPiece
            ? ownSizes
                .filter(({ size }) => isLowStock(size.quantity, limit))
                .map(({ size, label }) => ({ label, quantity: size.quantity }))
            : [],
        photo: mainPhotos.get(product.id) ?? null,
        // Pieces for sale if tracked by piece, otherwise the sizes.
        onOffer: (byPiece
          ? ownPieces.filter((piece) => piece.state === 'waiting_price' || piece.state === 'available')
          : ownSizes.map(({ size }) => size)
        ).some((item) => {
          const piece = 'sizeId' in item ? item : null;
          const sizeId = piece ? piece.sizeId : item.id;
          const active = activeOffer(
            savedPriceOf(item),
            { product: offerOf('productId', product.id), size: offerOf('sizeId', sizeId), piece: piece ? offerOf('pieceId', piece.id) : null },
            today,
          );
          return active !== null && !('ignored' in active);
        }),
      };
    });
    const wanted = (product: ProductSummary) =>
      filter === 'waiting_price' ? product.waitingPrice : filter === 'low_stock' ? product.lowStock : true;
    return { ok: true, products: products.filter(wanted) };
  });
}
