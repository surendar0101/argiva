import { getConfig } from '@argiva/config';
import {
  catalogOffers,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  categories,
  changeRequests,
  silverCategories,
  sizeValues,
} from '@argiva/db';
import {
  changeMode,
  checkOffer,
  hasOffer,
  indiaDate,
  isSameOffer,
  offerFromColumns,
  offerState,
  type Offer,
  type OfferState,
} from '@argiva/domain';
import { and, asc, eq, gte, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { assembleProduct } from '../../lib/catalog';
import type { Viewer } from '../auth/guard';
import {
  anyPriced,
  isRefusal,
  judgeOfferRequest,
  OFFER_REQUEST_TYPE,
  offerTargetName,
  readTarget,
  requestedOffer,
  saveOfferIn,
  type OfferTarget,
} from './offers';
import type { AuditTransaction } from './audit';
import { once } from './once';
import {
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  refuse,
  Refused,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';
import { chipCondition, filters, listOrder, productsOnOffer, querySchema, type ListQuery } from './product-list';
import { readRows } from './preview';
import { readFor, type Reader } from './read';
import { staffTile, type TileFacts } from './why-price';

/**
 * Offers on many products at once (a percentage off each), the list of every offer, and the ids
 * behind "select all". The rules are those of one offer (offers.ts) and the prices are the shop's
 * own reading of the rows, so a preview shows what the shop will charge.
 */

const MAX_PER_CALL = 200;
/** An offer that ended longer ago than this is left off the list; it stays in History. */
const ENDED_DAYS_SHOWN = 30;
const GONE = 'An item that no longer exists';
const ENDS_BEFORE_IT_STARTS = 'Ends before it starts.';

const now = (deps: PricingDeps) => (deps.now ?? (() => new Date()))();

/** 1 to 200 different product ids, in lower case, or null. */
function readIds(values: unknown[]): string[] | null {
  if (values.length < 1 || values.length > MAX_PER_CALL || !values.every((id) => typeof id === 'string' && isId(id))) return null;
  const ids = values.map((id) => id.toLowerCase());
  return new Set(ids).size === ids.length ? ids : null;
}

export interface OfferPreviewRow {
  productId: string;
  name: string;
  code: string;
  /** Of the product's offer; 0 when it never had one. Sent back to `saveOffers`. */
  expectedVersion: number;
  /** The price the shop strikes through beside the offer; null with no price. */
  fromPaise: number | null;
  /** The price the shop would show with this offer on its first day; null with no price or a refusal. */
  offerFromPaise: number | null;
  replaces: boolean;
  /** Where the product's stored offer stands today; null with none. */
  current: OfferState | null;
  /** Sizes with their own offer, or a piece with one, running that day: they keep their own price. */
  ownOffers: number;
  /** Why `saveOffers` would skip it, or null. */
  refusal: string | null;
}

/** The products with their sizes, pieces and offers, in three reads. */
async function readProducts(db: Reader, ids: string[]) {
  const sizeIds = db.select({ id: catalogProductSizes.id }).from(catalogProductSizes).where(inArray(catalogProductSizes.productId, ids));
  const pieceIds = db.select({ id: catalogPieces.id }).from(catalogPieces).where(inArray(catalogPieces.productId, ids));
  const [products, sizes, pieces, offers] = await Promise.all([
    db.select().from(catalogProducts).where(inArray(catalogProducts.id, ids)),
    db
      .select({ size: catalogProductSizes, label: sizeValues.label })
      .from(catalogProductSizes)
      .leftJoin(sizeValues, eq(sizeValues.id, catalogProductSizes.sizeValueId))
      .where(inArray(catalogProductSizes.productId, ids))
      // Sizes and pieces in the shop's order (`readParts` in catalog.ts), so a tie goes the same way.
      .orderBy(asc(sizeValues.position), asc(catalogProductSizes.id)),
    db
      .select()
      .from(catalogPieces)
      .where(inArray(catalogPieces.productId, ids))
      .orderBy(sql`length(${catalogPieces.code})`, asc(catalogPieces.code)),
    db
      .select()
      .from(catalogOffers)
      .where(or(inArray(catalogOffers.productId, ids), inArray(catalogOffers.sizeId, sizeIds), inArray(catalogOffers.pieceId, pieceIds))),
  ]);
  return { products, sizes, pieces, offers };
}

type Read = Awaited<ReturnType<typeof readProducts>>;

/** The offers read, with this one in place of the product's, as the shop will read them once saved. */
function withOffer(offers: Read['offers'], productId: string, offer: Offer): Read['offers'] {
  const wanted = { productId, sizeId: null, pieceId: null, percentBasisPoints: offer.percentBasisPoints!, priceBeforeGstPaise: null, startsOn: null, endsOn: null };
  return [...offers.filter((row) => row.productId !== productId), wanted as Read['offers'][number]];
}

/** `day` is the first the offer runs, `today` or later. */
async function previewRow(read: Read, productId: string, offer: Offer, today: string, day: string): Promise<OfferPreviewRow> {
  const product = read.products.find((one) => one.id === productId);
  if (!product) {
    return {
      productId,
      name: GONE,
      code: '',
      expectedVersion: 0,
      fromPaise: null,
      offerFromPaise: null,
      replaces: false,
      current: null,
      ownOffers: 0,
      refusal: refuse('not_found').message,
    };
  }
  const sizes = read.sizes.filter(({ size }) => size.productId === productId);
  const pieces = read.pieces.filter((piece) => piece.productId === productId);
  const current = read.offers.find((row) => row.productId === productId);
  const version = current?.version ?? 0;

  const judged = await judgeOfferRequest(
    { type: 'product', product, piece: null, price: null },
    version,
    { baseVersion: version, after: { offer } },
    today,
    () => anyPriced(sizes.map(({ size }) => size), pieces),
  );

  const inUse = current ? offerFromColumns(current) : null;
  const refused = judged.refusal ?? (inUse && isSameOffer(inUse, offer) ? { reason: 'nothing_changed' as const, message: undefined } : null);

  const shown = assembleProduct(
    { product, categoryName: '', categorySlug: '', silver: null },
    { sizes, pieces, offers: withOffer(read.offers, productId, offer), photos: [], occasions: [] },
    day,
  ).price;

  const kept = (match: (row: Read['offers'][number]) => boolean) => {
    const row = read.offers.find(match);
    const own = row && offerFromColumns(row);
    return !!own && offerState(own, day) === 'running';
  };
  const ownOffers = sizes.filter(
    ({ size }) =>
      kept((row) => row.sizeId === size.id) ||
      pieces.some(
        (piece) =>
          piece.sizeId === size.id &&
          (piece.state === 'available' || piece.state === 'waiting_price') &&
          kept((row) => row.pieceId === piece.id),
      ),
  ).length;

  return {
    productId,
    name: product.name,
    code: product.code,
    expectedVersion: version,
    fromPaise: shown ? (shown.wasPaise ?? shown.paise) : null,
    offerFromPaise: shown && !refused ? shown.paise : null,
    replaces: inUse !== null,
    current: inUse ? offerState(inUse, today) : null,
    ownOffers,
    refusal: refused ? refuse(refused.reason, refused.message).message : null,
  };
}

/**
 * What a percentage off would do to each product, in the order asked, for the Owner and a Manager,
 * with the shop tile of the first (null when it has no price or is refused).
 * It only reads. Prices are worked out on the offer's first day, or today when it starts no later.
 */
export async function previewOffers(
  viewer: Viewer,
  input: { productIds: string[]; percentBasisPoints: number; startsOn?: string | null | undefined; endsOn?: string | null | undefined },
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ rows: OfferPreviewRow[]; tile: TileFacts | null }>> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  const ids = Array.isArray(input?.productIds) ? readIds(input.productIds) : null;
  if (!ids) return refuse('invalid_details');
  const offer: Offer = { percentBasisPoints: input.percentBasisPoints, startsOn: input.startsOn ?? null, endsOn: input.endsOn ?? null };
  const today = indiaDate(now(deps));
  const problem = checkOffer('product', offer, today);
  if (problem) return refuse(problem, problem === 'offer_dates_order' ? ENDS_BEFORE_IT_STARTS : undefined);
  const day = offer.startsOn !== null && offer.startsOn > today ? offer.startsOn : today;

  return readFor<PricingResult<{ rows: OfferPreviewRow[]; tile: TileFacts | null }>>(deps, viewer, 'products.price', async (db) => {
    const read = await readProducts(db, ids);
    const rows = await Promise.all(ids.map((id) => previewRow(read, id, offer, today, day)));
    const first = rows[0]!;
    let tile: TileFacts | null = null;
    if (first.offerFromPaise !== null) {
      const found = await readRows(db, read.products.find((one) => one.id === first.productId)!);
      const offers = withOffer(found.offers, first.productId, offer);
      tile = staffTile(found, { ...found, offers }, day, deps.production ?? getConfig().appEnv === 'production');
    }
    return { ok: true, rows, tile };
  });
}

export interface SaveOffersInput {
  /** A UUID made once for this call and sent again on a retry (see once.ts). */
  token: string;
  /** A product by id, or any target of `listAllOffers`; a size or piece only to end its offer. */
  items: ({ expectedVersion: number } & ({ productId: string } | { target: OfferTarget }))[];
  /** A percentage off with its dates; null ends the offers. */
  offer: Offer | null;
}

export interface SkippedOffer {
  target: OfferTarget;
  name: string;
  message: string;
}

type Saved = {
  ok: true;
  mode: 'applied' | 'requested';
  /** Saved at once, or sent to the Owner. */
  done: number;
  /** A Manager's waiting requests taken back, because what they asked for is already in use. */
  withdrawn: number;
  skipped: SkippedOffer[];
};

/** 1 to 200 different items, or null. A size or piece is taken only when `ending`. */
function readItems(values: unknown[], ending: boolean) {
  if (values.length < 1 || values.length > MAX_PER_CALL) return null;
  const items: { target: OfferTarget; expectedVersion: number }[] = [];
  for (const value of values) {
    if (!value || typeof value !== 'object') return null;
    const { productId, target, expectedVersion } = value as { productId?: unknown; target?: unknown; expectedVersion?: unknown };
    const read = readTarget(target ?? { type: 'product', id: productId });
    if (isRefusal(read) || (read.type !== 'product' && !ending)) return null;
    if (!Number.isSafeInteger(expectedVersion) || (expectedVersion as number) < 0) return null;
    items.push({ target: read, expectedVersion: expectedVersion as number });
  }
  return new Set(items.map(({ target }) => `${target.type}:${target.id}`)).size === items.length ? items : null;
}

/** The product's name; for a size or piece, "Toe ring, Size 12". */
async function nameOf(tx: AuditTransaction, { type, id }: OfferTarget): Promise<string> {
  if (type !== 'product') return (await offerTargetName(tx, type, id)) ?? GONE;
  const [product] = await tx.select({ name: catalogProducts.name }).from(catalogProducts).where(eq(catalogProducts.id, id));
  return product?.name ?? GONE;
}

/**
 * Puts one offer on each product, or ends offers: applied at once for an Owner, one request each for a
 * Manager. Each is saved as `saveOffer` would; one that is out of date, refused or unchanged is
 * skipped and named, and the rest go ahead. At most 200. Only a call for one item marks its product as
 * changed (see `touchProduct`).
 */
export async function saveOffers(
  viewer: Viewer,
  input: SaveOffersInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<Omit<Saved, 'ok'>>> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  if (!input || typeof input !== 'object' || !Array.isArray(input.items)) return refuse('invalid_details');
  const items = readItems(input.items, input.offer === null);
  if (!items) return refuse('invalid_details');
  if (input.offer !== null && (typeof input.offer !== 'object' || Array.isArray(input.offer))) {
    return refuse(input.offer === undefined ? 'invalid_details' : 'invalid_offer_value');
  }
  // Only what a product offer is made of, whatever else was sent with it.
  const wanted: Offer | null =
    input.offer === null
      ? null
      : {
          ...(input.offer.percentBasisPoints == null ? {} : { percentBasisPoints: input.offer.percentBasisPoints }),
          ...(input.offer.priceBeforeGstPaise == null ? {} : { priceBeforeGstPaise: input.offer.priceBeforeGstPaise }),
          startsOn: input.offer.startsOn ?? null,
          endsOn: input.offer.endsOn ?? null,
        };

  return inTransaction<PricingResult<Omit<Saved, 'ok'>>>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.price');
    const mode = changeMode(actor.role);
    if (mode === 'none') stop('forbidden');
    await takePricingLock(tx);
    return once<Saved>(tx, { token: input.token, userId: actor.id, action: 'offers.save' }, async () => {
      const today = indiaDate(now(deps));
      // Inside `once`, so a retry after midnight still gets the first answer.
      const problem = wanted && checkOffer('product', wanted, today);
      if (problem) stop(problem, problem === 'offer_dates_order' ? ENDS_BEFORE_IT_STARTS : undefined);
      const skipped: SkippedOffer[] = [];
      const saver = { id: actor.id, mode, touches: items.length === 1 };
      let done = 0;
      let withdrawn = 0;
      for (const { target, expectedVersion } of items) {
        try {
          // A refusal undoes only this item; anything else undoes the whole call.
          const saved = await tx.transaction((savepoint) => saveOfferIn(savepoint, saver, target, expectedVersion, wanted, today));
          if (saved.status === 'withdrawn') withdrawn += 1;
          else done += 1;
        } catch (error) {
          if (!(error instanceof Refused)) throw error;
          skipped.push({ target, name: await nameOf(tx, target), message: error.refusal.message });
        }
      }
      return { ok: true, mode: mode === 'apply' ? 'applied' : 'requested', done, withdrawn, skipped };
    });
  });
}

export interface OfferListRow {
  target: OfferTarget;
  productId: string;
  code: string;
  name: string;
  /** "Whole product", "Size 12", "One size" or "Piece KADA-3". */
  label: string;
  offer: Offer;
  state: OfferState;
  version: number;
  /** A request to change or end it waits for the Owner. */
  waiting: boolean;
}

/**
 * Every offer on a product, size or piece, for the Owner and a Manager: by product name, the
 * product's own first, then sizes, then pieces. Left out: offers ended more than 30 days ago, and
 * those on archived products and on sold or withdrawn pieces, which the shop does not show.
 * `newWaiting` counts the requests for an offer whose target has no running or upcoming row here.
 */
export async function listAllOffers(viewer: Viewer, deps: PricingDeps = defaultDeps()): Promise<PricingResult<{ rows: OfferListRow[]; newWaiting: number }>> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  return readFor<PricingResult<{ rows: OfferListRow[]; newWaiting: number }>>(deps, viewer, 'products.price', async (db) => {
    const today = indiaDate(now(deps));
    const oldest = new Date(Date.parse(today) - ENDED_DAYS_SHOWN * 86_400_000).toISOString().slice(0, 10);
    const productId = sql<string>`coalesce(${catalogOffers.productId}, ${catalogProductSizes.productId}, ${catalogPieces.productId})`;
    const [found, waitingRows] = await Promise.all([
      db
        .select({
          offer: catalogOffers,
          product: { id: catalogProducts.id, code: catalogProducts.code, name: catalogProducts.name },
          sizeLabel: sizeValues.label,
          pieceCode: catalogPieces.code,
        })
        .from(catalogOffers)
        .leftJoin(catalogPieces, eq(catalogPieces.id, catalogOffers.pieceId))
        .leftJoin(catalogProductSizes, eq(catalogProductSizes.id, catalogOffers.sizeId))
        .leftJoin(sizeValues, eq(sizeValues.id, catalogProductSizes.sizeValueId))
        .innerJoin(catalogProducts, eq(catalogProducts.id, productId))
        .where(
          and(
            or(isNotNull(catalogOffers.percentBasisPoints), isNotNull(catalogOffers.priceBeforeGstPaise)),
            or(isNull(catalogOffers.endsOn), gte(catalogOffers.endsOn, oldest)),
            sql`${catalogProducts.state} <> 'archived'`,
            or(isNull(catalogPieces.id), inArray(catalogPieces.state, ['waiting_price', 'available'])),
          ),
        )
        .orderBy(
          asc(sql`lower(${catalogProducts.name})`),
          asc(catalogProducts.code),
          sql`(case when ${catalogOffers.productId} is not null then 0 when ${catalogOffers.sizeId} is not null then 1 else 2 end)`,
          asc(sizeValues.position),
          asc(catalogPieces.code),
        ),
      db
        .select({ targetType: changeRequests.targetType, targetId: changeRequests.targetId, after: changeRequests.after })
        .from(changeRequests)
        .where(and(eq(changeRequests.status, 'pending'), inArray(changeRequests.targetType, Object.values(OFFER_REQUEST_TYPE)))),
    ]);
    const waiting = new Set(waitingRows.map((row) => `${row.targetType}:${row.targetId}`));
    const rows = found.flatMap(({ offer: row, product, sizeLabel, pieceCode }): OfferListRow[] => {
      const offer = offerFromColumns(row);
      if (!hasOffer(offer)) return [];
      const target: OfferTarget = row.productId
        ? { type: 'product', id: row.productId }
        : row.sizeId
          ? { type: 'size', id: row.sizeId }
          : { type: 'piece', id: row.pieceId! };
      const label = row.productId ? 'Whole product' : row.pieceId ? `Piece ${pieceCode}` : sizeLabel === null ? 'One size' : `Size ${sizeLabel}`;
      return [
        {
          target,
          productId: product.id,
          code: product.code,
          name: product.name,
          label,
          offer,
          state: offerState(offer, today),
          version: row.version,
          waiting: waiting.has(`${OFFER_REQUEST_TYPE[target.type]}:${target.id}`),
        },
      ];
    });
    // An ended row is not the offer asked for: a request over it is a new one.
    const onList = new Set(
      rows.filter((row) => row.state !== 'ended').map(({ target }) => `${OFFER_REQUEST_TYPE[target.type]}:${target.id}`),
    );
    // A request to end an offer adds none.
    const newWaiting = waitingRows.filter((row) => requestedOffer(row.after) && !onList.has(`${row.targetType}:${row.targetId}`)).length;
    return { ok: true, rows, newWaiting };
  });
}

/**
 * The products the list shows for this query, in its order, for "select all": the first 200 ids and
 * how many there are.
 */
export async function matchingProductIds(
  viewer: Viewer,
  query: ListQuery,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ ids: string[]; total: number }>> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) return refuse('invalid_details');
  const search = parsed.data;

  return readFor<PricingResult<{ ids: string[]; total: number }>>(deps, viewer, 'products.price', async (db) => {
    const onOffer = search.chip === 'on_offer' ? await productsOnOffer(db, indiaDate(now(deps)), search) : [];
    const found = await db
      .select({ id: catalogProducts.id, total: sql<number>`(count(*) over ())::int` })
      .from(catalogProducts)
      .innerJoin(categories, eq(categories.id, catalogProducts.categoryId))
      .leftJoin(silverCategories, eq(silverCategories.id, catalogProducts.silverCategoryId))
      .where(and(chipCondition(search.chip, onOffer), filters(search)))
      .orderBy(...listOrder(search).orderBy)
      .limit(MAX_PER_CALL);
    return { ok: true, ids: found.map((row) => row.id), total: found[0]?.total ?? 0 };
  });
}
