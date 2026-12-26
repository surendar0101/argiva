import { getConfig } from '@argiva/config';
import { catalogPieces, users } from '@argiva/db';
import {
  activeOffer,
  givesSizePriceToPieces,
  hasOffer,
  indiaDate,
  offerFromColumns,
  offerState,
  stateAfterPricing,
  workOutPrice,
  type Offer,
  type SavedPrice,
} from '@argiva/domain';
import type { PriceInput, PriceResult } from '@argiva/pricing';
import { eq } from 'drizzle-orm';
import { assembleProduct, type CatalogProduct } from '../../lib/catalog';
import { typedPriceSchema } from '../../lib/product-schema';
import { formatRupees } from '../../lib/rupees';
import type { Viewer } from '../auth/guard';
import type { AuditTransaction } from './audit';
import { priceColumnsOf, readRows, staffPhoto } from './preview';
import { inputFrom, loadTarget, priceContext, suggestionFrom, unpriceable, type LoadedTarget, type PriceTarget } from './price-target';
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
  /** The saved price, before GST, when a person typed it; `at` and `by` are of its last save. */
  typed: { paise: number; at: Date; by: string } | null;
  /** The offer on the new price: the one running today, else the next to start. */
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

async function typedBy(tx: AuditTransaction, loaded: LoadedTarget): Promise<WhyPrice['typed']> {
  const { price } = loaded;
  const own = loaded.piece ?? loaded.size;
  if (!price || !own.pricedAt || (!price.handSet && price.input.method !== 'piece_rate')) return null;
  const [person] = own.pricedBy ? await tx.select({ name: users.name }).from(users).where(eq(users.id, own.pricedBy)) : [];
  return { paise: price.beforeGstPaise, at: own.pricedAt, by: person?.name ?? 'someone' };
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

/** What the shop's offer rule gives for this price today, or else on the day the next offer starts. */
function offerFor(price: SavedPrice, offers: ReturnType<typeof offersOn>, today: string): WhyPrice['offer'] {
  const next = Object.values(offers)
    .filter((offer) => hasOffer(offer) && offerState(offer, today) === 'upcoming')
    .map((offer) => offer!.startsOn!)
    .sort()[0];
  const running = activeOffer(price, offers, today);
  const active = running ?? (next ? activeOffer(price, offers, next) : null);
  if (!active || !('finalPaise' in active)) return null;
  return {
    finalPaise: active.finalPaise,
    percentBasisPoints: active.offer.percentBasisPoints ?? null,
    startsOn: active.offer.startsOn,
    running: active === running,
  };
}

/** The product's tile as it would be once this price is saved; its other prices stay as they are. */
async function tileWith(
  tx: AuditTransaction,
  loaded: LoadedTarget,
  rows: Rows,
  price: SavedPrice,
  today: string,
  production: boolean,
): Promise<TileFacts> {
  const columns = priceColumnsOf(price);
  const { piece, size, product } = loaded;
  // A size price also goes to that size's pieces waiting for one (see `applyPrice`).
  const taking = new Set(
    piece
      ? [piece.id]
      : givesSizePriceToPieces('size', product)
        ? (await tx.select({ id: catalogPieces.id }).from(catalogPieces).where(takesSizePrice(tx, size.id))).map((one) => one.id)
        : [],
  );
  const own = rows.photos.filter((photo) => photo.pieceId === null);
  const tile = assembleProduct(
    rows.listed,
    {
      sizes: piece ? rows.sizes : rows.sizes.map((one) => (one.size.id === size.id ? { ...one, size: { ...one.size, ...columns } } : one)),
      pieces: rows.pieces
        .map((one) => (taking.has(one.id) ? { ...one, ...columns, state: stateAfterPricing(one.state) } : one))
        .filter((one) => one.state === 'available'),
      offers: rows.offers,
      photos: production ? own.filter((photo) => !photo.sample) : own,
      occasions: rows.occasions,
    },
    today,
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
          ? await tileWith(tx, loaded, rows!, worked.price, today, deps.production ?? getConfig().appEnv === 'production')
          : null,
      },
    };
  });
}
