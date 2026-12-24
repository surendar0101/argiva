import {
  catalogOffers,
  catalogPhotos,
  catalogPieces,
  catalogProductOccasions,
  catalogProducts,
  catalogProductSizes,
  categories,
  getDb,
  occasions,
  silverCategories,
  sizeValues,
} from '@argiva/db';
import {
  canAdd,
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
import { and, asc, eq, exists, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { cache } from 'react';
import { savedPriceOf } from '../server/admin/product-reads';
import { shopPhoto, type ShopPhoto } from './shop-photos';
import { MOST_SHOWN } from './shop-view';

type Database = ReturnType<typeof getDb>;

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
  categorySlug: string;
  categoryName: string;
  /** Any of its own photos is a sample: the live site keeps it out of what search engines read. */
  sample: boolean;
  publishedAt: Date | null;
  /** Occasion names; retired ones are left out. */
  occasions: string[];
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
  /** Names of the occasions still in use. */
  occasions: string[];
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
    categorySlug: listed.categorySlug,
    categoryName: listed.categoryName,
    sample: parts.photos.some((one) => one.sample),
    publishedAt: product.publishedAt,
    occasions: parts.occasions,
  };
}

export function makeSearchPattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, '\\$&')}%`;
}

/** Published products in an active category, in name order. One wait. */
async function listPublished(
  db: Database,
  extra: SQL | undefined,
  order: SQL[] = [sql`lower(${catalogProducts.name})`, asc(catalogProducts.code)],
  limit?: number,
): Promise<ListedProduct[]> {
  const query = db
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
    .orderBy(...order)
    .$dynamic();
  const rows = await (limit === undefined ? query : query.limit(limit));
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

/** Everything the listed products are made of, in five queries sent together: one wait. */
async function readParts(db: Database, ids: string[]): Promise<Map<string, ProductParts>> {
  const parts = new Map<string, ProductParts>(ids.map((id) => [id, { sizes: [], pieces: [], offers: [], photos: [], occasions: [] }]));
  if (ids.length === 0) return parts;
  const sizeIds = db.select({ id: catalogProductSizes.id }).from(catalogProductSizes).where(inArray(catalogProductSizes.productId, ids));
  const pieceIds = db.select({ id: catalogPieces.id }).from(catalogPieces).where(inArray(catalogPieces.productId, ids));
  const [sizes, pieces, offers, photos, tagged] = await Promise.all([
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
    db
      .select({ productId: catalogProductOccasions.productId, name: occasions.name })
      .from(catalogProductOccasions)
      .innerJoin(occasions, eq(occasions.id, catalogProductOccasions.occasionId))
      .where(and(inArray(catalogProductOccasions.productId, ids), eq(occasions.retired, false)))
      .orderBy(asc(occasions.name)),
  ]);
  for (const entry of sizes) parts.get(entry.size.productId)?.sizes.push(entry);
  for (const piece of pieces) parts.get(piece.productId)?.pieces.push(piece);
  for (const photo of photos) parts.get(photo.productId)?.photos.push(photo);
  for (const { productId, name } of tagged) parts.get(productId)?.occasions.push(name);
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

async function shopProducts(db: Database, extra: SQL | undefined, order?: SQL[], limit?: number): Promise<CatalogProduct[]> {
  const listed = await listPublished(db, extra, order, limit);
  const parts = await readParts(
    db,
    listed.map(({ product }) => product.id),
  );
  const today = indiaDate(new Date());
  return listed.map((one) => assembleProduct(one, parts.get(one.product.id)!, today));
}

/** Wrapped in React's `cache`, so a page and the footer on it share one read. */
export const getCategories = cache(async (): Promise<Category[]> => {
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
});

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

/** The page's piece from the rows read for it. Pure. */
export function assembleDetail(listed: ListedProduct, parts: ProductParts, today: string): ProductDetail {
  const { product } = listed;
  return {
    ...assembleProduct(listed, parts, today),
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

export async function getProductBySlug(slug: string, db: Database = getDb()): Promise<ProductDetail | null> {
  const code = codeOfSlug(slug);
  if (code === null) return null;
  const [listed] = await listPublished(db, eq(catalogProducts.code, code));
  if (!listed) return null;
  const parts = (await readParts(db, [listed.product.id])).get(listed.product.id)!;
  return assembleDetail(listed, parts, indiaDate(new Date()));
}

export interface ProductPageData {
  product: ProductDetail;
  related: CatalogProduct[];
  collections: Category[];
}

/** How many other pieces of the collection the page offers. */
export const RELATED_LIMIT = 4;

/**
 * The piece, up to four other published pieces of its collection (addable ones first, then newest) and
 * the active collections. Null when missing, unpublished or in a retired collection. Two waits: the
 * listings together, then every part of every piece together; a missing piece stops after the first.
 */
export const getProductPage = cache(async (slug: string, db: Database = getDb()): Promise<ProductPageData | null> => {
  const code = codeOfSlug(slug);
  if (code === null) return null;
  const sameCollection = db.select({ id: catalogProducts.categoryId }).from(catalogProducts).where(eq(catalogProducts.code, code));
  const [[listed], neighbours, collections] = await Promise.all([
    listPublished(db, eq(catalogProducts.code, code)),
    // A little over the limit, so addable ones can move ahead of sold-out ones.
    listPublished(
      db,
      and(inArray(catalogProducts.categoryId, sameCollection), sql`${catalogProducts.code} <> ${code}`),
      [
        // What can be bought first, so sold-out newer pieces never push it out of the limit.
        sql`(exists (select 1 from ${catalogProductSizes} where ${catalogProductSizes.productId} = ${catalogProducts.id} and ${catalogProductSizes.quantity} > 0) or exists (select 1 from ${catalogPieces} where ${catalogPieces.productId} = ${catalogProducts.id} and ${catalogPieces.state} = 'available')) desc`,
        sql`${catalogProducts.publishedAt} desc nulls last`,
        asc(catalogProducts.code),
      ],
      RELATED_LIMIT * 2,
    ),
    getCategories(),
  ]);
  if (!listed) return null;
  const parts = await readParts(db, [listed.product.id, ...neighbours.map(({ product }) => product.id)]);
  const today = indiaDate(new Date());
  const related = neighbours.map((one) => assembleProduct(one, parts.get(one.product.id)!, today));
  const addable = (one: CatalogProduct) => one.options.some(canAdd);
  // The query already put stock first; this settles price too. Array sort is stable, so newest first holds.
  related.sort((a, b) => Number(addable(b)) - Number(addable(a)));
  return {
    product: assembleDetail(listed, parts.get(listed.product.id)!, today),
    related: related.slice(0, RELATED_LIMIT),
    collections,
  };
});

/** Every published piece with its last change, and whether any of its photos is a sample. One wait. */
export async function getSitemapProducts(db: Database = getDb()): Promise<{ slug: string; updatedAt: Date; sample: boolean }[]> {
  const result = await db
    .select({
      code: catalogProducts.code,
      updatedAt: catalogProducts.updatedAt,
      sample: sql<boolean>`exists (select 1 from ${catalogPhotos} where ${catalogPhotos.productId} = ${catalogProducts.id} and ${catalogPhotos.sample})`,
    })
    .from(catalogProducts)
    .innerJoin(categories, eq(catalogProducts.categoryId, categories.id))
    .where(and(eq(catalogProducts.state, 'published'), eq(categories.isActive, true)))
    .orderBy(catalogProducts.code);
  return result.map(({ code, updatedAt, sample }) => ({ slug: code.toLowerCase(), updatedAt, sample }));
}

export async function getPublishedProductSlugs(db: Database = getDb()): Promise<string[]> {
  return (await getSitemapProducts(db)).map(({ slug }) => slug);
}

export async function getProductsByCategory(
  categoryId: string,
  db: Database = getDb(),
): Promise<CatalogProduct[]> {
  return shopProducts(db, eq(catalogProducts.categoryId, categoryId));
}

/** The published products of one collection, found by its address: two waits. */
export function getProductsBySlug(slug: string, db: Database = getDb()): Promise<CatalogProduct[]> {
  return shopProducts(db, eq(categories.slug, slug));
}

/** Every published product, for the home page and the lists: two waits. */
export function getShopProducts(db: Database = getDb()): Promise<CatalogProduct[]> {
  return shopProducts(db, undefined);
}

/**
 * How alike a search and a name must be to count as the same word spelled badly. `word_similarity`
 * (pg_trgm) scores the search against the closest stretch of the name, 0 to 1. Measured on the
 * catalog's words: "ankelt" for "anklets" scores 0.43, "jumkas" for "jhumkas" 0.57, "rign" for
 * "rings" 0.40, "zzzz" and unrelated words 0.00. 0.35 keeps those spelling slips; a worse
 * scramble ("chian", 0.33) is left out, because lowering it much further starts to admit noise.
 */
export const SIMILARITY_THRESHOLD = 0.35;
/** Under this many letters there is too little to compare, so only the plain matches apply. */
const MIN_SIMILAR_LENGTH = 3;
const MAX_QUERY_LENGTH = 100;

/** The words of a search as a pattern for `ilike`, starting at the front of the name. */
const makePrefixPattern = (value: string): string => `${value.replace(/[\\%_]/g, '\\$&')}%`;

/** What a search matches and how the matches are ordered. The query only ever travels as a parameter. */
function searchMatch(query: string): { where: SQL; order: SQL[] } {
  const pattern = makeSearchPattern(query);
  const finishPattern = makeSearchPattern(query.replace(/[\s-]+/g, '_'));
  const purityQuery = query.replace(/%+\s*$/, '').trim();
  // Calculator products take purity and finish from their silver category.
  const finish = sql`coalesce(${silverCategories.finish}, ${catalogProducts.finish})`;
  const purity = sql`coalesce(${silverCategories.purity}, ${catalogProducts.purity})`;
  const compare = query.length >= MIN_SIMILAR_LENGTH;
  const nameScore = sql`word_similarity(${query}, ${catalogProducts.name})`;
  const collectionScore = sql`word_similarity(${query}, ${categories.name})`;
  const where = or(
    ilike(catalogProducts.name, pattern),
    ilike(catalogProducts.description, pattern),
    ilike(categories.name, pattern),
    ilike(catalogProducts.code, pattern),
    ilike(finish, finishPattern),
    purityQuery ? ilike(purity, makeSearchPattern(purityQuery)) : undefined,
    compare ? sql`${nameScore} >= ${SIMILARITY_THRESHOLD}` : undefined,
    compare ? sql`${collectionScore} >= ${SIMILARITY_THRESHOLD}` : undefined,
  )!;
  // The exact name, then names that start with the words, then names that hold them, then the rest.
  const rank = sql`case
    when lower(${catalogProducts.name}) = lower(${query}) then 0
    when ${catalogProducts.name} ilike ${makePrefixPattern(query)} then 1
    when ${catalogProducts.name} ilike ${pattern} then 2
    else 3 end`;
  const order = [rank, ...(compare ? [sql`greatest(${nameScore}, ${collectionScore}) desc`] : []), sql`lower(${catalogProducts.name})`, asc(catalogProducts.code)];
  return { where, order };
}

/** Published products for a search, spelling slips forgiven: two waits. */
export async function getSearchProducts(searchTerm: string, db: Database = getDb()): Promise<CatalogProduct[]> {
  const query = searchTerm.trim().slice(0, MAX_QUERY_LENGTH);
  if (!query) return [];
  const { where, order } = searchMatch(query);
  return shopProducts(db, where, order, MOST_SHOWN);
}

export const SUGGESTED_PRODUCTS = 6;
export const SUGGESTED_COLLECTIONS = 3;

/**
 * What the search panel offers as the shopper types: the best few products and collections. The
 * product matches and the collections are read together; the prices and pictures of the few
 * products follow, so two waits however many products there are.
 */
export async function getSearchSuggestions(
  searchTerm: string,
  db: Database = getDb(),
): Promise<{ products: CatalogProduct[]; collections: Pick<Category, 'slug' | 'name'>[] }> {
  const query = searchTerm.trim().slice(0, MAX_QUERY_LENGTH);
  if (!query) return { products: [], collections: [] };
  const { where, order } = searchMatch(query);
  const near =
    query.length >= MIN_SIMILAR_LENGTH
      ? or(ilike(categories.name, makeSearchPattern(query)), sql`word_similarity(${query}, ${categories.name}) >= ${SIMILARITY_THRESHOLD}`)
      : ilike(categories.name, makeSearchPattern(query));
  const [products, collections] = await Promise.all([
    shopProducts(db, where, order, SUGGESTED_PRODUCTS),
    db
      .select({ slug: categories.slug, name: categories.name })
      .from(categories)
      // A collection with nothing published in it is a dead end, so it is not offered.
      .where(
        and(
          eq(categories.isActive, true),
          near,
          exists(
            db
              .select({ one: sql`1` })
              .from(catalogProducts)
              .where(and(eq(catalogProducts.categoryId, categories.id), eq(catalogProducts.state, 'published'))),
          ),
        ),
      )
      .orderBy(sql`case when lower(${categories.name}) = lower(${query}) then 0 when ${categories.name} ilike ${makePrefixPattern(query)} then 1 else 2 end`, sql`word_similarity(${query}, ${categories.name}) desc`, asc(categories.displayOrder))
      .limit(SUGGESTED_COLLECTIONS),
  ]);
  return { products, collections };
}
