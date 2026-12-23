import { createHmac, timingSafeEqual } from 'node:crypto';
import { getConfig, requireAuthConfig } from '@argiva/config';
import {
  catalogOffers,
  catalogPhotos,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  categories,
  changeRequests,
  finishTypeEnum,
  purityGradeEnum,
  silverCategories,
  stockSettings,
  users,
  type FinishType,
  type PurityGrade,
} from '@argiva/db';
import {
  activeOffer,
  can,
  changeMode,
  hasLowStock,
  indiaDate,
  isWaitingForPrice,
  missingForPublishing,
  offerFromColumns,
  type AdminRole,
  type Offer,
  type PricingMethod,
  type ProductState,
  type PublishItem,
  type SavedPrice,
  type Tracking,
} from '@argiva/domain';
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { smallPhoto, type ShownPhoto } from '../../lib/photo-files';
import { DEFAULT_LOW_STOCK_LIMIT, MAX_NAME_LENGTH, PLAIN_TEXT } from '../../lib/pricing-limits';
import type { Viewer } from '../auth/guard';
import { defaultDeps, mayAttempt, refuse, type PricingDeps, type PricingResult } from './pricing-shared';
import { savedPriceOf } from './product-reads';
import { readFor, type Reader } from './read';
import { requestedPrice } from './saved-price';

/**
 * The staff product list: one page at a time, filtered and sorted in the database, with a count for
 * each chip and the lookup of a typed or scanned code.
 *
 * Low stock, needs price and waiting are also written as SQL here, because a page cannot be cut from
 * the whole list without them. Tests compare them with the domain rules. Whether an offer is running
 * and lower than the price is not written twice: the database only finds the items that have one, and
 * `activeOffer` decides.
 */

export type ListChip = 'all' | 'draft' | 'needs_price' | 'waiting' | 'low_stock' | 'on_offer' | 'live' | 'archived';
export type ListSort = 'changed' | 'name' | 'price' | 'stock';

export interface ListQuery {
  q?: string;
  chip: ListChip;
  sort: ListSort;
  categoryIds: string[];
  silver: { purity: PurityGrade; finish: FinishType }[];
  method?: PricingMethod;
  noPhoto: boolean;
  /** `next` of the page before. */
  after?: string;
}

export interface ListRow {
  id: string;
  code: string;
  name: string;
  categoryName: string;
  state: ProductState;
  needsPrice: boolean;
  /** A price request is waiting on this product; false for a role that may not set prices. */
  waiting: boolean;
  /** The lowest price waiting for the Owner; null for a role that may not set prices, or if it cannot be read. */
  waitingPaise: number | null;
  /** This person asked for one of the waiting prices; false for a role that may not set prices. */
  waitingMine: boolean;
  /** The Owner sent back this person's own price, and nothing has replaced it since. */
  sentBack: boolean;
  /** The normal prices of what is for sale. */
  price: { fromPaise: number; toPaise: number } | null;
  /** What customers pay with a running offer, or will pay when an upcoming one starts. */
  offer: {
    percentBasisPoints: number | null;
    fromPaise: number;
    toPaise: number;
    startsOn: string | null;
    endsOn: string | null;
    running: boolean;
  } | null;
  stock: { count: number; pieces: boolean; low: boolean };
  missing: PublishItem[];
  photo: ShownPhoto | null;
  changedAt: Date;
  changedBy: string | null;
}

export const PAGE_SIZE = 50;
const MAX_CODE_LENGTH = 100;
const CHIPS = ['all', 'draft', 'needs_price', 'waiting', 'low_stock', 'on_offer', 'live', 'archived'] as const;
/** Sorts after every real price, so a product without one comes last and pages like any other. */
const NO_PRICE = '9223372036854775807';

const querySchema = z.object({
  q: z.string().trim().max(MAX_NAME_LENGTH).regex(PLAIN_TEXT).optional(),
  chip: z.enum(CHIPS),
  sort: z.enum(['changed', 'name', 'price', 'stock']),
  // `guid`, because the seeded categories have ids that `uuid` refuses.
  categoryIds: z.array(z.guid()).max(100),
  silver: z.array(z.object({ purity: z.enum(purityGradeEnum), finish: z.enum(finishTypeEnum) })).max(20),
  method: z.enum(['calculator', 'piece_rate']).optional(),
  noPhoto: z.boolean(),
});
type Query = z.infer<typeof querySchema>;

/*
 * The parts of the SQL. Each refers to the product row of the query it is used in.
 */

/** Typed text is looked for as it is, not as a pattern. */
const literal = (text: string) => text.replace(/[\\%_]/g, '\\$&');

const sizesOfProduct = sql`${catalogProductSizes} where ${catalogProductSizes.productId} = ${catalogProducts.id}`;
const piecesOfProduct = sql`${catalogPieces} where ${catalogPieces.productId} = ${catalogProducts.id}`;
const byPiece = sql`${catalogProducts.tracking} = 'piece'`;

const availablePieces = sql`(select count(*) from ${piecesOfProduct} and ${catalogPieces.state} = 'available')`;
const stockCount = sql`(case when ${byPiece} then ${availablePieces}
  else (select coalesce(sum(${catalogProductSizes.quantity}), 0) from ${sizesOfProduct}) end)::bigint`;

const lowestPrice = sql`coalesce(case when ${byPiece}
  then (select min(${catalogPieces.priceFinalPaise}) from ${piecesOfProduct} and ${catalogPieces.state} in ('available', 'waiting_price'))
  else (select min(${catalogProductSizes.priceFinalPaise}) from ${sizesOfProduct}) end, ${sql.raw(NO_PRICE)})::bigint`;

/** As `isWaitingForPrice`. */
const needsPrice = sql`(case when ${byPiece}
  then exists (select 1 from ${piecesOfProduct} and ${catalogPieces.state} = 'waiting_price')
  else exists (select 1 from ${sizesOfProduct} and ${catalogProductSizes.priceInput} is null) end)`;

const stockLimit = sql`coalesce(${catalogProducts.lowStockLimit}, (select ${stockSettings.lowStockLimit} from ${stockSettings} limit 1), ${sql.raw(String(DEFAULT_LOW_STOCK_LIMIT))})`;

/** As `hasLowStock`, for a product that is not archived. */
const lowStock = sql`(case when ${byPiece}
  then exists (select 1 from ${piecesOfProduct}) and ${availablePieces} <= ${stockLimit}
  else exists (select 1 from ${sizesOfProduct} and ${catalogProductSizes.quantity} <= ${stockLimit}) end)`;

/**
 * Waiting requests are few, so their products are found once, as a set; asked product by product this
 * is several times slower over a thousand of them.
 */
const waiting = sql`${catalogProducts.id} in (
  select ${catalogProductSizes.productId} from ${changeRequests}
  inner join ${catalogProductSizes} on ${catalogProductSizes.id} = ${changeRequests.targetId}
  where ${changeRequests.status} = 'pending' and ${changeRequests.targetType} = 'size_price'
  union select ${catalogPieces.productId} from ${changeRequests}
  inner join ${catalogPieces} on ${catalogPieces.id} = ${changeRequests.targetId}
  where ${changeRequests.status} = 'pending' and ${changeRequests.targetType} = 'piece_price')`;

const notArchived = ne(catalogProducts.state, 'archived');

function chipCondition(chip: ListChip, onOffer: string[]): SQL {
  switch (chip) {
    case 'all':
      return notArchived;
    case 'draft':
      return eq(catalogProducts.state, 'draft');
    case 'live':
      return eq(catalogProducts.state, 'published');
    case 'archived':
      return eq(catalogProducts.state, 'archived');
    case 'needs_price':
      return and(notArchived, needsPrice)!;
    case 'low_stock':
      return and(notArchived, lowStock)!;
    case 'waiting':
      return and(notArchived, waiting)!;
    case 'on_offer':
      // One array, not a parameter for each id: there can be thousands.
      return onOffer.length ? sql`${catalogProducts.id} = any(${`{${onOffer.join(',')}}`}::uuid[])` : sql`false`;
  }
}

/**
 * The products that hold the search text. Three separate lookups, joined as one set, so that the name
 * and code indexes are used; a single "or" across them would read every product.
 */
function searchCondition(q: string): SQL {
  const any = `%${literal(q)}%`;
  return sql`${catalogProducts.id} in (
    select ${catalogProducts.id} from ${catalogProducts} where lower(${catalogProducts.name}) like lower(${any})
    union select ${catalogProducts.id} from ${catalogProducts} where lower(${catalogProducts.code}) like lower(${any})
    union select ${catalogPieces.productId} from ${catalogPieces} where ${catalogPieces.code} like upper(${`${literal(q)}%`}))`;
}

/** 0 for the exact code of a product or piece, 1 for a code that starts with the text, 2 for the rest. */
function searchRank(q: string): SQL {
  const start = `${literal(q)}%`;
  return sql`(case
    when lower(${catalogProducts.code}) = lower(${q}) or exists (select 1 from ${piecesOfProduct} and ${catalogPieces.code} = upper(${q})) then 0
    when lower(${catalogProducts.code}) like lower(${start}) or exists (select 1 from ${piecesOfProduct} and ${catalogPieces.code} like upper(${start})) then 1
    else 2 end)`;
}

/** The search and the filters; the chip is apart, because the counts need the rest without it. */
function filters(query: Query): SQL | undefined {
  const purity = sql`coalesce(${silverCategories.purity}, ${catalogProducts.purity})`;
  const finish = sql`coalesce(${silverCategories.finish}, ${catalogProducts.finish})`;
  return and(
    query.q ? searchCondition(query.q) : undefined,
    query.categoryIds.length ? inArray(catalogProducts.categoryId, query.categoryIds) : undefined,
    query.silver.length
      ? or(...query.silver.map((one) => sql`(${purity} = ${one.purity} and ${finish} = ${one.finish})`))
      : undefined,
    query.method ? eq(catalogProducts.method, query.method) : undefined,
    query.noPhoto
      ? sql`not exists (select 1 from ${catalogPhotos} where ${catalogPhotos.productId} = ${catalogProducts.id} and ${catalogPhotos.pieceId} is null)`
      : undefined,
  );
}

/*
 * The cursor: the sort values of the last row given, so the next page starts after that row whatever
 * has been added or removed meanwhile. It is signed together with the search it belongs to, so one
 * that was edited, made up or taken from another search is ignored. The sort value travels as the
 * database's own text, which keeps the microseconds of a time.
 */

interface Cursor {
  rank: number;
  key: string;
  id: string;
}

const cursorSchema = z.tuple([z.number().int(), z.string(), z.guid()]);

function mark(body: string, query: Query): string {
  const { q, chip, sort, categoryIds, silver, method, noPhoto } = query;
  const search = JSON.stringify([q ?? '', chip, sort, [...categoryIds].sort(), silver, method ?? null, noPhoto]);
  return createHmac('sha256', requireAuthConfig(getConfig()).secret).update(`product-list\n${search}\n${body}`).digest('base64url');
}

function writeCursor({ rank, key, id }: Cursor, query: Query): string {
  const body = Buffer.from(JSON.stringify([rank, key, id])).toString('base64url');
  return `${body}.${mark(body, query)}`;
}

function readCursor(value: unknown, query: Query): Cursor | null {
  if (typeof value !== 'string' || value.length > 2_000) return null;
  const [body = '', given = '', ...rest] = value.split('.');
  const wanted = Buffer.from(mark(body, query));
  if (rest.length || Buffer.byteLength(given) !== wanted.length || !timingSafeEqual(Buffer.from(given), wanted)) return null;
  const [rank, key, id] = cursorSchema.parse(JSON.parse(Buffer.from(body, 'base64url').toString()));
  return { rank, key, id };
}

/*
 * What is for sale and its offers: the sizes of a product tracked by count, or the pieces waiting or
 * available of one tracked by piece.
 */

type OfferColumns = Parameters<typeof offerFromColumns>[0] | null;
interface Item {
  price: SavedPrice | null;
  offers: { product: Offer | null; size: Offer | null; piece: Offer | null };
}
const offerOf = (columns: OfferColumns) => (columns ? offerFromColumns(columns) : null);

/** The offer that applies to an item on a day, if it is lower than the normal price. */
function lower(item: Item, day: string) {
  const active = activeOffer(item.price, item.offers, day);
  return active && !('ignored' in active) ? active : null;
}

function offerOfRow(items: Item[], today: string): ListRow['offer'] {
  const starts = items
    .flatMap(({ offers }) => Object.values(offers).map((offer) => offer?.startsOn ?? null))
    .filter((day) => day !== null && day > today)
    .sort() as string[];
  // Today first; failing that, the first coming day on which an offer lowers a price.
  for (const day of [today, ...starts]) {
    const prices = items.flatMap((item) => (item.price ? [{ normal: item.price.finalPaise, active: lower(item, day) }] : []));
    const lowered = prices
      .flatMap((one) => (one.active ? [one.active] : []))
      .sort((a, b) => a.finalPaise - b.finalPaise);
    const first = lowered[0];
    if (!first) continue;
    const paid = prices.map((one) => one.active?.finalPaise ?? one.normal);
    const percent = first.offer.percentBasisPoints ?? null;
    return {
      percentBasisPoints: lowered.every((one) => (one.offer.percentBasisPoints ?? null) === percent) ? percent : null,
      fromPaise: Math.min(...paid),
      toPaise: Math.max(...paid),
      startsOn: first.offer.startsOn,
      endsOn: first.offer.endsOn,
      running: day === today,
    };
  }
  return null;
}

/**
 * The products of this search and these filters, not archived, on which an offer is running today.
 * The database keeps only the items with an offer that is not removed and runs today, and sends only
 * what `activeOffer` needs to decide whether it lowers the price.
 */
async function productsOnOffer(db: Reader, today: string, query: Query): Promise<string[]> {
  const productOffer = alias(catalogOffers, 'product_offer');
  const sizeOffer = alias(catalogOffers, 'size_offer');
  const pieceOffer = alias(catalogOffers, 'piece_offer');
  // An offer that does not run today is never chosen, so leaving it out of the join changes nothing.
  const running = (offer: typeof productOffer | typeof sizeOffer | typeof pieceOffer) =>
    and(
      or(isNotNull(offer.percentBasisPoints), isNotNull(offer.priceBeforeGstPaise)),
      or(isNull(offer.startsOn), lte(offer.startsOn, today)),
      or(isNull(offer.endsOn), gte(offer.endsOn, today)),
    );
  const columns = (offer: typeof productOffer | typeof sizeOffer | typeof pieceOffer) => ({
    // First, and never null: Drizzle drops a joined object whose first column is null.
    id: offer.id,
    percentBasisPoints: offer.percentBasisPoints,
    priceBeforeGstPaise: offer.priceBeforeGstPaise,
    startsOn: offer.startsOn,
    endsOn: offer.endsOn,
  });
  // The price is the piece's for a product tracked by piece, else the size's.
  const price = <K extends 'priceBeforeGstPaise' | 'priceFinalPaise' | 'priceHandSet' | 'priceInput'>(column: K) =>
    sql`case when ${byPiece} then ${catalogPieces[column]} else ${catalogProductSizes[column]} end`.mapWith(
      catalogProductSizes[column],
    );
  const rows = await db
    .select({
      id: catalogProducts.id,
      priceBeforeGstPaise: price('priceBeforeGstPaise'),
      priceFinalPaise: price('priceFinalPaise'),
      priceHandSet: price('priceHandSet'),
      priceInput: price('priceInput'),
      productOffer: columns(productOffer),
      sizeOffer: columns(sizeOffer),
      pieceOffer: columns(pieceOffer),
    })
    .from(catalogProducts)
    .innerJoin(categories, eq(categories.id, catalogProducts.categoryId))
    .leftJoin(silverCategories, eq(silverCategories.id, catalogProducts.silverCategoryId))
    .innerJoin(catalogProductSizes, eq(catalogProductSizes.productId, catalogProducts.id))
    .leftJoin(
      catalogPieces,
      and(byPiece, eq(catalogPieces.sizeId, catalogProductSizes.id), inArray(catalogPieces.state, ['waiting_price', 'available'])),
    )
    .leftJoin(productOffer, and(eq(productOffer.productId, catalogProducts.id), running(productOffer)))
    .leftJoin(sizeOffer, and(eq(sizeOffer.sizeId, catalogProductSizes.id), running(sizeOffer)))
    .leftJoin(pieceOffer, and(eq(pieceOffer.pieceId, catalogPieces.id), running(pieceOffer)))
    .where(
      and(
        notArchived,
        filters(query),
        sql`case when ${byPiece} then ${catalogPieces.priceInput} else ${catalogProductSizes.priceInput} end is not null`,
        sql`coalesce(${productOffer.id}, ${sizeOffer.id}, ${pieceOffer.id}) is not null`,
      ),
    );
  const found = new Set<string>();
  for (const row of rows) {
    if (found.has(row.id)) continue;
    const item: Item = {
      price: savedPriceOf(row),
      offers: { product: offerOf(row.productOffer), size: offerOf(row.sizeOffer), piece: offerOf(row.pieceOffer) },
    };
    if (lower(item, today)) found.add(row.id);
  }
  return [...found];
}

/** The sizes, pieces, offers and price requests of the products of one page. */
async function partsOf(db: PricingDeps['db'], ids: string[], role: Promise<AdminRole>) {
  const sizesRead = db
    .select({ size: catalogProductSizes, offer: catalogOffers })
    .from(catalogProductSizes)
    .leftJoin(catalogOffers, eq(catalogOffers.sizeId, catalogProductSizes.id))
    .where(inArray(catalogProductSizes.productId, ids));
  const piecesRead = db
    .select({ piece: catalogPieces, offer: catalogOffers })
    .from(catalogPieces)
    .leftJoin(catalogOffers, eq(catalogOffers.pieceId, catalogPieces.id))
    .where(inArray(catalogPieces.productId, ids));
  // The newest request for each size or piece, a waiting one before any other. Asked only for those
  // who may set prices, by the role in the database.
  const requestsRead = async () => {
    if (!can(await role, 'products.price')) return [];
    const targets = sql`(select ${catalogProductSizes.id} from ${catalogProductSizes} where ${inArray(catalogProductSizes.productId, ids)}
      union all select ${catalogPieces.id} from ${catalogPieces} where ${inArray(catalogPieces.productId, ids)})`;
    return db
      .selectDistinctOn([changeRequests.targetType, changeRequests.targetId], {
        targetId: changeRequests.targetId,
        status: changeRequests.status,
        after: changeRequests.after,
        requestedBy: changeRequests.requestedBy,
        decidedAt: changeRequests.decidedAt,
      })
      .from(changeRequests)
      .where(and(inArray(changeRequests.targetType, ['size_price', 'piece_price']), sql`${changeRequests.targetId} in ${targets}`))
      .orderBy(
        changeRequests.targetType,
        changeRequests.targetId,
        sql`(${changeRequests.status} = 'pending') desc`,
        desc(changeRequests.createdAt),
        desc(changeRequests.id),
      );
  };
  const [sizes, pieces, requests] = await Promise.all([sizesRead, piecesRead, requestsRead()]);
  return { sizes, pieces, requests };
}

/** One page of the list. A `chip` of `waiting` is the plain list for a role that may not set prices. */
export async function listProductPage(
  viewer: Viewer,
  query: ListQuery,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ rows: ListRow[]; next: string | null; total: number }>> {
  type Page = PricingResult<{ rows: ListRow[]; next: string | null; total: number }>;
  if (!mayAttempt(viewer, 'products.view')) return refuse('forbidden');
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) return refuse('invalid_details');

  return readFor<Page>(deps, viewer, 'products.view', async (db, role) => {
    const asked = parsed.data;
    const chip = asked.chip === 'waiting' && !can(await role, 'products.price') ? 'all' : asked.chip;
    const search: Query = { ...asked, chip };
    const after = readCursor(query.after, search);
    const today = indiaDate(deps.now?.() ?? new Date());
    const onOffer = chip === 'on_offer' ? await productsOnOffer(db, today, search) : [];
    // Those are already searched and filtered, so their number is the total and is not asked again.
    const known = chip === 'on_offer' ? onOffer.length : null;
    const matching = and(chipCondition(chip, onOffer), filters(search));

    const [key, type] = {
      changed: [sql`${catalogProducts.updatedAt}`, sql`timestamptz`],
      name: [sql`lower(${catalogProducts.name})`, sql`text`],
      price: [lowestPrice, sql`bigint`],
      stock: [stockCount, sql`bigint`],
    }[search.sort] as [SQL, SQL];
    const newestFirst = search.sort === 'changed';
    const direction = newestFirst ? desc : asc;
    const rank = search.q ? searchRank(search.q) : null;

    let afterLast: SQL | undefined;
    if (after) {
      const beyond = sql`(${key}, ${catalogProducts.id}) ${sql.raw(newestFirst ? '<' : '>')} (${after.key}::${type}, ${after.id}::uuid)`;
      afterLast = rank ? sql`(${rank} > ${after.rank} or (${rank} = ${after.rank} and ${beyond}))` : beyond;
    }

    const count = () =>
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(catalogProducts)
        .innerJoin(categories, eq(categories.id, catalogProducts.categoryId))
        .leftJoin(silverCategories, eq(silverCategories.id, catalogProducts.silverCategoryId))
        .where(matching);

    // One more than a page, to know whether there is another.
    const found = await db
      .select({
        product: catalogProducts,
        categoryName: categories.name,
        changedBy: users.name,
        offer: catalogOffers,
        limit: sql<number>`${stockLimit}`,
        photo: sql<Parameters<typeof smallPhoto>[0] | null>`(
          select json_build_object('id', ${catalogPhotos.id}, 'alt', ${catalogPhotos.alt}, 'keyPrefix', ${catalogPhotos.keyPrefix},
            'width', ${catalogPhotos.width}, 'height', ${catalogPhotos.height})
          from ${catalogPhotos}
          where ${catalogPhotos.productId} = ${catalogProducts.id} and ${catalogPhotos.pieceId} is null
          order by ${catalogPhotos.position}, ${catalogPhotos.createdAt} limit 1)`,
        total: known === null ? sql<number>`(${count()})` : sql<number>`${known}::int`,
        key: sql<string>`(${key})::text`,
        rank: rank ? sql<number>`${rank}` : sql<number>`0`,
      })
      .from(catalogProducts)
      .innerJoin(categories, eq(categories.id, catalogProducts.categoryId))
      .leftJoin(silverCategories, eq(silverCategories.id, catalogProducts.silverCategoryId))
      .leftJoin(users, eq(users.id, catalogProducts.updatedBy))
      .leftJoin(catalogOffers, eq(catalogOffers.productId, catalogProducts.id))
      .where(and(matching, afterLast))
      .orderBy(...(rank ? [asc(rank)] : []), direction(key), direction(catalogProducts.id))
      .limit(PAGE_SIZE + 1);

    const shown = found.slice(0, PAGE_SIZE);
    const last = shown.at(-1);
    const next = found.length > PAGE_SIZE && last ? writeCursor({ rank: last.rank, key: last.key, id: last.product.id }, search) : null;
    // Each row carries the total; an empty page after the first has to ask for it.
    const total = found[0]?.total ?? known ?? (after ? (await count())[0]!.total : 0);
    if (!shown.length) return { ok: true, rows: [], next, total };

    const { sizes, pieces, requests } = await partsOf(db, shown.map((row) => row.product.id), role);
    const actorRole = await role;

    const rows = shown.map(({ product, categoryName, changedBy, offer, limit, photo }): ListRow => {
      const ownSizes = sizes.filter(({ size }) => size.productId === product.id);
      const ownPieces = pieces.filter(({ piece }) => piece.productId === product.id);
      const tracking: Tracking = product.tracking;
      const productOffer = offerOf(offer);
      const sizeOffers = new Map(ownSizes.map((one) => [one.size.id, offerOf(one.offer)]));
      const items: Item[] =
        tracking === 'piece'
          ? ownPieces
              .filter(({ piece }) => piece.state === 'waiting_price' || piece.state === 'available')
              .map((one) => ({
                price: savedPriceOf(one.piece),
                offers: { product: productOffer, size: sizeOffers.get(one.piece.sizeId) ?? null, piece: offerOf(one.offer) },
              }))
          : ownSizes.map(({ size }) => ({
              price: savedPriceOf(size),
              offers: { product: productOffer, size: sizeOffers.get(size.id) ?? null, piece: null },
            }));
      const prices = items.flatMap((item) => (item.price ? [item.price.finalPaise] : []));
      const archived = product.state === 'archived';
      const pieceStates = ownPieces.map(({ piece }) => piece.state);

      // When each size or piece was last priced: a price saved after a rejection answers it.
      const pricedAt = new Map([...ownSizes.map(({ size }) => size), ...ownPieces.map(({ piece }) => piece)].map((one) => [one.id, one.pricedAt]));
      const own = archived ? [] : requests.filter((request) => pricedAt.has(request.targetId!));
      const asked = own.flatMap((request) => {
        const price = request.status === 'pending' ? requestedPrice(request.after) : null;
        return price ? [{ finalPaise: price.finalPaise, by: request.requestedBy }] : [];
      });
      // Nobody can price a piece that was sold or withdrawn, so there is nothing to do about it.
      const gone = new Set(ownPieces.flatMap(({ piece }) => (piece.state === 'sold' || piece.state === 'withdrawn' ? [piece.id] : [])));
      const sentBack =
        changeMode(actorRole) === 'request' &&
        own.some((request) => {
          if (request.status !== 'rejected' || request.requestedBy !== viewer.id || gone.has(request.targetId!)) return false;
          const priced = pricedAt.get(request.targetId!);
          return !priced || priced <= request.decidedAt!;
        });

      return {
        id: product.id,
        code: product.code,
        name: product.name,
        categoryName,
        state: product.state,
        needsPrice: isWaitingForPrice(
          tracking,
          ownSizes.map(({ size }) => size.priceInput !== null),
          pieceStates,
        ),
        // As the `waiting` chip: any pending request, whether or not its amount can be read.
        waiting: own.some((request) => request.status === 'pending'),
        waitingPaise: asked.length ? Math.min(...asked.map((one) => one.finalPaise)) : null,
        waitingMine: asked.some((one) => one.by === viewer.id),
        sentBack,
        price: prices.length ? { fromPaise: Math.min(...prices), toPaise: Math.max(...prices) } : null,
        offer: archived ? null : offerOfRow(items, today),
        stock: {
          count:
            tracking === 'piece'
              ? pieceStates.filter((state) => state === 'available').length
              : ownSizes.reduce((sum, { size }) => sum + size.quantity, 0),
          pieces: tracking === 'piece',
          low: hasLowStock({ state: product.state, tracking, limit, quantities: ownSizes.map(({ size }) => size.quantity), pieceStates }),
        },
        missing: missingForPublishing({
          ...product,
          photos: photo ? [{ pieceId: null }] : [],
          sizes: ownSizes.map(({ size }) => ({ price: size.priceInput })),
          pieces: ownPieces.map(({ piece }) => piece),
        }),
        photo: photo ? smallPhoto(photo) : null,
        changedAt: product.updatedAt,
        changedBy,
      };
    });
    return { ok: true, rows, next, total };
  });
}

/**
 * How many products each chip would show with this search and these filters. There is no `waiting`
 * count for a role that may not set prices.
 */
export async function countProducts(
  viewer: Viewer,
  query: ListQuery,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ counts: Partial<Record<ListChip, number>> }>> {
  type Counted = PricingResult<{ counts: Partial<Record<ListChip, number>> }>;
  if (!mayAttempt(viewer, 'products.view')) return refuse('forbidden');
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) return refuse('invalid_details');

  return readFor<Counted>(deps, viewer, 'products.view', async (db, role) => {
    const onOffer = await productsOnOffer(db, indiaDate(deps.now?.() ?? new Date()), parsed.data);
    const fields = Object.fromEntries(
      CHIPS.map((chip) => [chip, sql<number>`(count(*) filter (where ${chipCondition(chip, onOffer)}))::int`]),
    ) as Record<ListChip, SQL<number>>;
    const [row] = await db
      .select(fields)
      .from(catalogProducts)
      .innerJoin(categories, eq(categories.id, catalogProducts.categoryId))
      .leftJoin(silverCategories, eq(silverCategories.id, catalogProducts.silverCategoryId))
      .where(filters(parsed.data));
    const counts: Partial<Record<ListChip, number>> = { ...row! };
    if (!can(await role, 'products.price')) delete counts.waiting;
    return { ok: true, counts };
  });
}

/**
 * The product a typed or scanned code belongs to: one that is not archived before one that is, then
 * a piece code before a product code. Only a whole code matches. An archived product is named too, so
 * the same thing is not added twice.
 */
export async function findPiece(
  viewer: Viewer,
  codeOrTag: string,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ found: { productId: string; pieceId: string | null; archived: boolean } | null }>> {
  type Found = PricingResult<{ found: { productId: string; pieceId: string | null; archived: boolean } | null }>;
  if (!mayAttempt(viewer, 'products.view')) return refuse('forbidden');
  if (typeof codeOrTag !== 'string') return refuse('invalid_details');
  const code = codeOrTag.trim();
  const readable = code.length > 0 && code.length <= MAX_CODE_LENGTH && PLAIN_TEXT.test(code);

  return readFor<Found>(deps, viewer, 'products.view', async (db) => {
    if (!readable) return { ok: true, found: null };
    const piece = db
      .select({ productId: catalogPieces.productId, pieceId: sql<string | null>`${catalogPieces.id}`.as('piece_id'), state: catalogProducts.state })
      .from(catalogPieces)
      .innerJoin(catalogProducts, eq(catalogProducts.id, catalogPieces.productId))
      .where(sql`${catalogPieces.code} = upper(${code})`);
    const product = db
      .select({ productId: catalogProducts.id, pieceId: sql<string | null>`null::uuid`.as('piece_id'), state: catalogProducts.state })
      .from(catalogProducts)
      .where(sql`lower(${catalogProducts.code}) = lower(${code})`);
    const rows = await piece.unionAll(product);
    const behind = (row: (typeof rows)[number]) => (row.state === 'archived' ? 2 : 0) + (row.pieceId ? 0 : 1);
    const match = rows.sort((a, b) => behind(a) - behind(b))[0];
    return {
      ok: true,
      found: match ? { productId: match.productId, pieceId: match.pieceId, archived: match.state === 'archived' } : null,
    };
  });
}
