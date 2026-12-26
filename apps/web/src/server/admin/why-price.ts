import { getConfig } from '@argiva/config';
import { auditLogs, catalogPieces, changeRequests, users } from '@argiva/db';
import {
  activeOffer,
  givesSizePriceToPieces,
  hasOffer,
  indiaDate,
  isSamePrice,
  offerFromColumns,
  offerState,
  reviewPrice,
  stateAfterPricing,
  workOutPrice,
  type Offer,
  type SavedPrice,
} from '@argiva/domain';
import type { PriceInput, PriceResult } from '@argiva/pricing';
import { and, desc, eq, inArray, lt } from 'drizzle-orm';
import { assembleProduct, type CatalogProduct } from '../../lib/catalog';
import { typedPriceSchema } from '../../lib/product-schema';
import { formatRupees } from '../../lib/rupees';
import type { Viewer } from '../auth/guard';
import type { AuditTransaction } from './audit';
import { priceColumnsOf, readRows, staffPhoto } from './preview';
import {
  inputFrom,
  loadTarget,
  priceContext,
  suggestionFrom,
  unpriceable,
  type LoadedTarget,
  type PieceRow,
  type PriceTarget,
  type SizeRow,
} from './price-target';
import { isRefusal, readTarget, takesSizePrice } from './prices';
import {
  defaultDeps,
  inTransaction,
  mayAttempt,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';
import { savedPriceOf } from './product-reads';
import { checkRates, ratesOf, readProposed, type ProposedRate } from './rate-change';

/**
 * Why a price is what it is: the sums for one size or piece, and how the shop would show its product
 * at that price. It only reads. The amounts come from the pricing package, the offer price from
 * `offerPrice` and the tile from the shop's own reading of the rows, so none can differ from what the
 * shop charges. The browser sends only the target, a typed price and proposed rates.
 */

/** What `ProductTile` takes. */
export type TileFacts = CatalogProduct;

export interface WhyPrice {
  /** The silver value and each charge; they add up to `totalPaise`. None for a typed-only price. */
  lines: { label: string; detail: string; paise: number }[];
  totalPaise: number;
  /** The price before GST: the total after rounding, or the typed price. */
  roundedPaise: number;
  /** Null while GST is off. */
  gstPaise: number | null;
  finalPaise: number | null;
  /** Why no price can be worked out; the amounts are then empty. */
  problem: string | null;
  /** The price saved now, with the silver rate it was worked out at. */
  was: { finalPaise: number; ratePaisePerGram: number | null } | null;
  /**
   * The saved price, before GST, when a person typed it: who first saved that value and when (for a
   * Manager's, who asked and when). Both null when the audit log cannot say.
   */
  typed: { paise: number; at: Date | null; by: string | null } | null;
  /** The offer on the new price: the one running today, else the next to start that lowers it. */
  offer: { finalPaise: number; percentBasisPoints: number | null; startsOn: string | null; running: boolean } | null;
  tile: TileFacts | null;
}

export interface WhyPriceInput {
  target: PriceTarget;
  /** A price before GST to show instead of the worked-out one. */
  typedPricePaise?: number | undefined;
  /** Rates not saved yet, to work the price out with. */
  proposed?: ProposedRate[] | undefined;
}

type Rows = Awaited<ReturnType<typeof readRows>>;

function sums(input: PriceInput, result: PriceResult) {
  if (!result.ok) return { lines: [], totalPaise: 0, roundedPaise: 0, gstPaise: null, finalPaise: null, problem: result.detail };
  const silver =
    input.method === 'calculator' && result.silverValuePaise !== null
      ? [
          {
            label: 'Silver',
            detail: `${input.weightCentigrams! / 100} g × ${formatRupees(input.ratePaisePerGram!)} a gram`,
            paise: result.silverValuePaise,
          },
        ]
      : [];
  return {
    lines: [...silver, ...result.lines.map((line) => ({ label: line.name, detail: line.explanation, paise: line.amountPaise }))],
    totalPaise: result.subtotalPaise ?? result.chosenPaise,
    roundedPaise: result.chosenPaise,
    gstPaise: input.gst.enabled ? result.gstPaise : null,
    finalPaise: result.finalPaise,
    problem: null,
  };
}

/**
 * The audit entry that first saved the value the target holds now: the oldest of the newest run of
 * `price.saved` entries with that price before GST, typed or worked out alike. A piece priced from
 * its size is followed to the size's entries. Null when the value is older than the log says (a piece
 * copies its size's price when added, with no entry); undefined when no newest entry has this price.
 */
async function firstSaved(
  tx: AuditTransaction,
  entityId: string,
  price: SavedPrice,
  upTo?: Date,
): Promise<{ userId: string | null; at: Date; requestId: string | null; requestedBy: string | null } | null | undefined> {
  const entries = await tx
    .select({ userId: auditLogs.userId, at: auditLogs.createdAt, details: auditLogs.details })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.entityId, entityId),
        eq(auditLogs.action, 'price.saved'),
        // A Date holds milliseconds and the column finer: the entry written at `upTo` is included.
        upTo && lt(auditLogs.createdAt, new Date(upTo.getTime() + 1)),
      ),
    )
    .orderBy(desc(auditLogs.createdAt));
  let first: Awaited<ReturnType<typeof firstSaved>>;
  for (const { userId, at, details } of entries) {
    const saved = (details ?? {}) as Partial<Record<'fromSize' | 'requestId' | 'requestedBy', string>> & {
      beforeGstPaise?: number;
      handSet?: boolean;
      fromFinalPaise?: number | null;
    };
    if (saved.fromSize) {
      const origin = await firstSaved(tx, saved.fromSize, price, at);
      return origin === undefined ? first : origin;
    }
    if (saved.beforeGstPaise !== price.beforeGstPaise || saved.handSet !== price.handSet) return first;
    first = { userId, at, requestId: saved.requestId ?? null, requestedBy: saved.requestedBy ?? null };
    // There was no price before this one, so anything older belongs to a price since cleared.
    if (saved.fromFinalPaise === null) return first;
  }
  // The log ran out while a price was already there: who first set it is not known.
  return first && null;
}

async function typedBy(tx: AuditTransaction, loaded: LoadedTarget): Promise<WhyPrice['typed']> {
  const { price } = loaded;
  if (!price || (!price.handSet && price.input.method !== 'piece_rate')) return null;
  const first = await firstSaved(tx, loaded.id, price);
  if (!first) return { paise: price.beforeGstPaise, at: null, by: null };
  const by = first.requestedBy ?? first.userId;
  const [person] = by ? await tx.select({ name: users.name }).from(users).where(eq(users.id, by)) : [];
  const [request] = first.requestId
    ? await tx.select({ at: changeRequests.createdAt }).from(changeRequests).where(eq(changeRequests.id, first.requestId))
    : [];
  return { paise: price.beforeGstPaise, at: request?.at ?? first.at, by: person?.name ?? null };
}

function offersOn(loaded: LoadedTarget, rows: Rows) {
  const of = (key: 'productId' | 'sizeId' | 'pieceId', id: string | undefined): Offer | null => {
    const row = rows.offers.find((offer) => offer[key] === id);
    return row ? offerFromColumns(row) : null;
  };
  return {
    product: of('productId', loaded.product.id),
    size: of('sizeId', loaded.size.id),
    piece: loaded.piece ? of('pieceId', loaded.piece.id) : null,
  };
}

/**
 * What the shop's offer rule gives for this price today, or else on the first later day an offer
 * starts that does lower it.
 */
function offerFor(price: SavedPrice, offers: ReturnType<typeof offersOn>, today: string): WhyPrice['offer'] {
  const starts = Object.values(offers)
    .filter((offer) => hasOffer(offer) && offerState(offer, today) === 'upcoming')
    .map((offer) => offer!.startsOn!)
    .sort();
  for (const day of [today, ...starts]) {
    const active = activeOffer(price, offers, day);
    if (!active || !('finalPaise' in active)) continue;
    return {
      finalPaise: active.finalPaise,
      percentBasisPoints: active.offer.percentBasisPoints ?? null,
      startsOn: active.offer.startsOn,
      running: day === today,
    };
  }
  return null;
}

type Columns = ReturnType<typeof priceColumnsOf>;

/**
 * The product's other sizes and pieces at the proposed rate, by id, as publishing the review's rows
 * would leave them. A price typed by hand or with a request waiting stays, as the review leaves it
 * unticked.
 */
async function repriced(
  tx: AuditTransaction,
  context: Awaited<ReturnType<typeof priceContext>>,
  loaded: LoadedTarget,
  rows: Rows,
): Promise<Map<string, Columns>> {
  const { product } = loaded;
  const ids = [...rows.sizes.map(({ size }) => size.id), ...rows.pieces.map((piece) => piece.id)];
  const requests = await tx
    .select({ targetId: changeRequests.targetId })
    .from(changeRequests)
    .where(
      and(
        eq(changeRequests.status, 'pending'),
        inArray(changeRequests.targetType, ['size_price', 'piece_price']),
        inArray(changeRequests.targetId, ids),
      ),
    );
  const waiting = new Set(requests.map((request) => request.targetId));
  const changed = new Map<string, Columns>();
  const consider = (id: string, row: SizeRow, piece: PieceRow | null) => {
    const price = savedPriceOf(piece ?? row);
    if (id === loaded.id || !price || price.handSet || waiting.has(id)) return;
    const input = inputFrom(context, { product, size: row, piece });
    if (!reviewPrice(price, input).listed) return;
    const worked = workOutPrice(input);
    if (worked.ok) changed.set(id, priceColumnsOf(worked.price));
  };
  // A calculator product tracked by piece is priced piece by piece, never by size.
  if (product.tracking !== 'piece') for (const { size } of rows.sizes) consider(size.id, size, null);
  for (const piece of rows.pieces) {
    if (piece.state !== 'waiting_price' && piece.state !== 'available') continue;
    consider(piece.id, rows.sizes.find(({ size }) => size.id === piece.sizeId)!.size, piece);
  }
  return changed;
}

/**
 * The product's tile as it would be once this price is saved, with the others at a proposed rate
 * (`others`) and the rest as they are.
 */
async function tileWith(
  tx: AuditTransaction,
  loaded: LoadedTarget,
  rows: Rows,
  { price, basisKey }: { price: SavedPrice; basisKey: string },
  others: Map<string, Columns>,
  today: string,
  production: boolean,
): Promise<TileFacts> {
  const columns = priceColumnsOf(price);
  const { piece, size, product } = loaded;
  // A size price that changes also goes to that size's pieces waiting for one (see `savePriceIn`).
  const changes = !loaded.price || !isSamePrice(loaded.price, price, basisKey);
  const taking = new Set(
    piece
      ? [piece.id]
      : changes && givesSizePriceToPieces('size', product)
        ? (await tx.select({ id: catalogPieces.id }).from(catalogPieces).where(takesSizePrice(tx, size.id))).map((one) => one.id)
        : [],
  );
  return staffTile(
    rows,
    {
      sizes: rows.sizes.map((one) => {
        const own = !piece && one.size.id === size.id ? columns : others.get(one.size.id);
        return own ? { ...one, size: { ...one.size, ...own } } : one;
      }),
      pieces: rows.pieces.map((one) => {
        const own = taking.has(one.id) ? columns : others.get(one.id);
        return own ? { ...one, ...own, state: stateAfterPricing(one.state) } : one;
      }),
      offers: rows.offers,
    },
    today,
    production,
  );
}

/**
 * The shop's reading of a product's rows as staff see it: the pieces for sale and the product's own
 * photos, with sample photos left out in production.
 */
export function staffTile(
  rows: Rows,
  { sizes, pieces, offers }: Pick<Rows, 'sizes' | 'pieces' | 'offers'>,
  day: string,
  production: boolean,
): TileFacts {
  const own = rows.photos.filter((photo) => photo.pieceId === null);
  const tile = assembleProduct(
    rows.listed,
    {
      sizes,
      pieces: pieces.filter((one) => one.state === 'available'),
      offers,
      photos: production ? own.filter((photo) => !photo.sample) : own,
      occasions: rows.occasions,
    },
    day,
  );
  return { ...tile, photo: tile.photo && staffPhoto(tile.photo), worn: tile.worn && staffPhoto(tile.worn) };
}

/**
 * The sums and the shop tile for one size or piece, for the Owner and a Manager. Without a typed
 * price a calculated product shows the worked-out price and a piece-rate one its saved price.
 */
export async function whyPrice(
  viewer: Viewer,
  input: WhyPriceInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ why: WhyPrice }>> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const target = readTarget(input.target);
  if (isRefusal(target)) return target;
  const typed = typedPriceSchema.safeParse(input.typedPricePaise);
  if (!typed.success) return refuse('invalid_price');
  const proposed = readProposed(input.proposed);
  if (isRefusal(proposed)) return proposed;

  return inTransaction<PricingResult<{ why: WhyPrice }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.price');
    // As the review: the rates, settings and prices are read as one moment.
    await takePricingLock(tx);
    const rates = ratesOf(await checkRates(tx, proposed));
    const loaded = await loadTarget(tx, target);
    const reason = unpriceable(loaded);
    if (reason) stop(reason);
    const context = await priceContext(tx, loaded.product, rates);
    // As publishing: a piece-rate price left out is the saved one.
    const chosen = typed.data ?? (loaded.product.method === 'piece_rate' ? loaded.price?.beforeGstPaise : undefined);
    const priceInput = inputFrom(context, loaded, chosen);
    const worked = workOutPrice(priceInput);

    const today = indiaDate(deps.now?.() ?? new Date());
    const rows = worked.ok ? await readRows(tx, loaded.product) : null;
    const saved = loaded.price;
    return {
      ok: true,
      why: {
        ...sums(priceInput, suggestionFrom(context, loaded, chosen)),
        was: saved && {
          finalPaise: saved.finalPaise,
          ratePaisePerGram: saved.input.method === 'calculator' ? (saved.input.ratePaisePerGram ?? null) : null,
        },
        typed: await typedBy(tx, loaded),
        offer: worked.ok ? offerFor(worked.price, offersOn(loaded, rows!), today) : null,
        tile: worked.ok
          ? await tileWith(
              tx,
              loaded,
              rows!,
              worked,
              rates.has(loaded.product.silverCategoryId ?? '') ? await repriced(tx, context, loaded, rows!) : new Map<string, Columns>(),
              today,
              deps.production ?? getConfig().appEnv === 'production',
            )
          : null,
      },
    };
  });
}
