import {
  catalogOffers,
  catalogPhotos,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  categories,
  getDb,
  silverCategories,
  sizeValues,
} from '@argiva/db';
import {
  indiaDate,
  offerFromColumns,
  shopOptions,
  shopPrice,
  type FinishType,
  type Offer,
  type PurityGrade,
  type ShopOption,
  type ShopPrice,
  type ShopRow,
} from '@argiva/domain';
import { and, asc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { savedPriceOf } from '../server/admin/product-reads';
import { shopPhoto, type ShopPhoto } from './shop-photos';

type Database = ReturnType<typeof getDb>;

export interface CatalogFilters {
  purity?: PurityGrade;
  finish?: FinishType;
  /** Compared with the price now (`price.paise`). */
  minPricePaise?: number;
  maxPricePaise?: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface CatalogProduct {
  id: string;
  name: string;
  /** The product code in lower case. */
  slug: string;
  price: ShopPrice | null;
  options: ShopOption[];
  purity: PurityGrade;
  purityVerified: boolean;
  finish: FinishType;
  /** Only when the product shows weight and every option weighs the same. */
  weightCentigrams: number | null;
  soldAsPair: boolean;
  /** The first and second photo of the product itself. */
  photo: ShopPhoto | null;
  worn: ShopPhoto | null;
}

export interface ProductDetail extends CatalogProduct {
  description: string;
  careInstructions: string | null;
  returnEligibility: string | null;
  dimensions: string | null;
  searchTitle: string | null;
  metaDescription: string | null;
  category: Pick<Category, 'name' | 'slug'>;
  photos: ShopPhoto[];
}

type ProductRow = typeof catalogProducts.$inferSelect;
type SizeRow = typeof catalogProductSizes.$inferSelect;
type PieceRow = typeof catalogPieces.$inferSelect;
type OfferRow = typeof catalogOffers.$inferSelect;
type PhotoRow = typeof catalogPhotos.$inferSelect;

interface ListedProduct {
  product: ProductRow;
  categoryName: string;
  categorySlug: string;
  silver: { purity: PurityGrade; purityVerified: boolean; finish: FinishType } | null;
}

interface ProductParts {
  sizes: { size: SizeRow; label: string | null }[];
  pieces: PieceRow[];
  /** The offers on this product, its sizes and its pieces. */
  offers: OfferRow[];
  /** Own photos in order. */
  photos: PhotoRow[];
}

/** The code in the address: lower case in the address, upper case in the database. */
export const codeOfSlug = (slug: string): string | null => (/^[A-Za-z0-9-]+$/.test(slug) ? slug.toUpperCase() : null);

/** One product as the shop shows it, from the rows read for it. Pure. */
export function assembleProduct(listed: ListedProduct, parts: ProductParts, today: string): CatalogProduct {
  const { product, silver } = listed;
  const offerOf = (key: 'productId' | 'sizeId' | 'pieceId', id: string): Offer | null => {
    const row = parts.offers.find((offer) => offer[key] === id);
    return row ? offerFromColumns(row) : null;
  };
  const row: ShopRow = {
    tracking: product.tracking,
    showWeight: product.shownFields.weight,
    offer: offerOf('productId', product.id),
    sizes: parts.sizes.map(({ size, label }) => ({
      id: size.id,
      label,
      quantity: size.quantity,
      weightCentigrams: size.weightCentigrams,
      price: savedPriceOf(size),
      offer: offerOf('sizeId', size.id),
    })),
    pieces: parts.pieces.map((piece) => ({
      id: piece.id,
      sizeId: piece.sizeId,
      code: piece.code,
      state: piece.state,
      weightCentigrams: piece.weightCentigrams,
      price: savedPriceOf(piece),
      offer: offerOf('pieceId', piece.id),
    })),
  };
  const options = shopOptions(row, today);
  const weights = new Set(options.map((option) => option.weightCentigrams));
  const [weight] = [...weights];
  const [photo, worn] = parts.photos;
  return {
    id: product.id,
    name: product.name,
    slug: product.code.toLowerCase(),
    price: shopPrice(options),
    options,
    purity: silver?.purity ?? product.purity!,
    purityVerified: silver?.purityVerified ?? product.purityVerified ?? false,
    finish: silver?.finish ?? product.finish!,
    weightCentigrams: weights.size === 1 && weight !== null && weight !== undefined ? weight : null,
    soldAsPair: product.soldAsPair,
    photo: photo ? shopPhoto(photo) : null,
    worn: worn ? shopPhoto(worn) : null,
  };
}

function matches(product: CatalogProduct, filters: CatalogFilters | undefined): boolean {
  if (!filters) return true;
  if (filters.purity && product.purity !== filters.purity) return false;
  if (filters.finish && product.finish !== filters.finish) return false;
  const price = product.price?.paise ?? null;
  if (filters.minPricePaise !== undefined && (price === null || price < filters.minPricePaise)) return false;
  if (filters.maxPricePaise !== undefined && (price === null || price > filters.maxPricePaise)) return false;
  return true;
}

export function makeSearchPattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, '\\$&')}%`;
}

/** Published products in an active category, in name order. One wait. */
async function listPublished(db: Database, extra: SQL | undefined): Promise<ListedProduct[]> {
  const rows = await db
    .select({
      product: catalogProducts,
      categoryName: categories.name,
      categorySlug: categories.slug,
      silverPurity: silverCategories.purity,
      silverVerified: silverCategories.purityVerified,
      silverFinish: silverCategories.finish,
    })
    .from(catalogProducts)
    .innerJoin(categories, eq(categories.id, catalogProducts.categoryId))
    .leftJoin(silverCategories, eq(silverCategories.id, catalogProducts.silverCategoryId))
    .where(and(eq(catalogProducts.state, 'published'), eq(categories.isActive, true), extra))
    .orderBy(sql`lower(${catalogProducts.name})`, asc(catalogProducts.code));
  return rows.map((row) => ({
    product: row.product,
    categoryName: row.categoryName,
    categorySlug: row.categorySlug,
    silver:
      row.silverPurity === null || row.silverFinish === null
        ? null
        : { purity: row.silverPurity, purityVerified: row.silverVerified ?? false, finish: row.silverFinish },
  }));
}

/** Everything the listed products are made of, in four queries sent together: one wait. */
async function readParts(db: Database, ids: string[]): Promise<Map<string, ProductParts>> {
  const parts = new Map<string, ProductParts>(ids.map((id) => [id, { sizes: [], pieces: [], offers: [], photos: [] }]));
  if (ids.length === 0) return parts;
  const sizeIds = db.select({ id: catalogProductSizes.id }).from(catalogProductSizes).where(inArray(catalogProductSizes.productId, ids));
  const pieceIds = db.select({ id: catalogPieces.id }).from(catalogPieces).where(inArray(catalogPieces.productId, ids));
  const [sizes, pieces, offers, photos] = await Promise.all([
    db
      .select({ size: catalogProductSizes, label: sizeValues.label })
      .from(catalogProductSizes)
      .leftJoin(sizeValues, eq(sizeValues.id, catalogProductSizes.sizeValueId))
      .where(inArray(catalogProductSizes.productId, ids))
      .orderBy(asc(sizeValues.position), asc(catalogProductSizes.id)),
    db
      .select()
      .from(catalogPieces)
      .where(and(inArray(catalogPieces.productId, ids), eq(catalogPieces.state, 'available')))
      // Shorter codes first, so CODE-10 follows CODE-9.
      .orderBy(sql`length(${catalogPieces.code})`, asc(catalogPieces.code)),
    db
      .select()
      .from(catalogOffers)
      .where(
        or(
          inArray(catalogOffers.productId, ids),
          inArray(catalogOffers.sizeId, sizeIds),
          inArray(catalogOffers.pieceId, pieceIds),
        ),
      ),
    db
      .select()
      .from(catalogPhotos)
      .where(and(inArray(catalogPhotos.productId, ids), isNull(catalogPhotos.pieceId)))
      .orderBy(asc(catalogPhotos.position), asc(catalogPhotos.createdAt)),
  ]);
  for (const entry of sizes) parts.get(entry.size.productId)?.sizes.push(entry);
  for (const piece of pieces) parts.get(piece.productId)?.pieces.push(piece);
  for (const photo of photos) parts.get(photo.productId)?.photos.push(photo);
  // An offer belongs to one product, size or piece; give it to the product that owns it.
  const productOfSize = new Map(sizes.map(({ size }) => [size.id, size.productId]));
  const productOfPiece = new Map(pieces.map((piece) => [piece.id, piece.productId]));
  for (const offer of offers) {
    const owner =
      offer.productId ?? (offer.sizeId ? productOfSize.get(offer.sizeId) : offer.pieceId ? productOfPiece.get(offer.pieceId) : undefined);
    if (owner) parts.get(owner)?.offers.push(offer);
  }
  return parts;
}

async function shopProducts(db: Database, extra: SQL | undefined): Promise<CatalogProduct[]> {
  const listed = await listPublished(db, extra);
  const parts = await readParts(
    db,
    listed.map(({ product }) => product.id),
  );
  const today = indiaDate(new Date());
  return listed.map((one) => assembleProduct(one, parts.get(one.product.id)!, today));
}

export async function getCategories(): Promise<Category[]> {
  const db = getDb();
  const result = await db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      description: categories.description,
    })
    .from(categories)
    .where(eq(categories.isActive, true))
    .orderBy(categories.displayOrder);
  
  return result;
}

export async function getCategoryBySlug(slug: string): Promise<Category | null> {
  const db = getDb();
  const result = await db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      description: categories.description,
    })
    .from(categories)
    .where(and(eq(categories.slug, slug), eq(categories.isActive, true)))
    .limit(1);
  
  return result[0] || null;
}

export async function getProductBySlug(slug: string, db: Database = getDb()): Promise<ProductDetail | null> {
  const code = codeOfSlug(slug);
  if (code === null) return null;
  const [listed] = await listPublished(db, eq(catalogProducts.code, code));
  if (!listed) return null;
  const parts = (await readParts(db, [listed.product.id])).get(listed.product.id)!;
  const { product } = listed;
  return {
    ...assembleProduct(listed, parts, indiaDate(new Date())),
    description: product.description ?? '',
    careInstructions: product.careInstructions,
    returnEligibility: product.returnEligibility,
    dimensions: product.dimensions,
    searchTitle: product.searchTitle,
    metaDescription: product.searchDescription,
    category: { name: listed.categoryName, slug: listed.categorySlug },
    photos: parts.photos.map(shopPhoto),
  };
}

export async function getPublishedProductSlugs(db: Database = getDb()): Promise<string[]> {
  const result = await db
    .select({ code: catalogProducts.code })
    .from(catalogProducts)
    .innerJoin(categories, eq(catalogProducts.categoryId, categories.id))
    .where(and(eq(catalogProducts.state, 'published'), eq(categories.isActive, true)))
    .orderBy(catalogProducts.code);
  return result.map(({ code }) => code.toLowerCase());
}

export async function getProductsByCategory(
  categoryId: string,
  filters?: CatalogFilters,
  db: Database = getDb(),
): Promise<CatalogProduct[]> {
  const products = await shopProducts(db, eq(catalogProducts.categoryId, categoryId));
  return products.filter((product) => matches(product, filters));
}

export async function getSearchProducts(searchTerm: string, db: Database = getDb()): Promise<CatalogProduct[]> {
  const query = searchTerm.trim();
  if (!query) return [];

  const pattern = makeSearchPattern(query);
  const finishPattern = makeSearchPattern(query.replace(/[\s-]+/g, '_'));
  const purityQuery = query.replace(/%+\s*$/, '').trim();
  // Calculator products take purity and finish from their silver category.
  const finish = sql`coalesce(${silverCategories.finish}, ${catalogProducts.finish})`;
  const purity = sql`coalesce(${silverCategories.purity}, ${catalogProducts.purity})`;
  return shopProducts(
    db,
    or(
      ilike(catalogProducts.name, pattern),
      ilike(catalogProducts.description, pattern),
      ilike(categories.name, pattern),
      ilike(catalogProducts.code, pattern),
      ilike(finish, finishPattern),
      purityQuery ? ilike(purity, makeSearchPattern(purityQuery)) : undefined,
    ),
  );
}
