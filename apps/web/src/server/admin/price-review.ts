import { catalogPieces, catalogProducts, catalogProductSizes, changeRequests, silverCategories, sizeValues } from '@argiva/db';
import { changeMode, reviewPrice, type SavedPrice } from '@argiva/domain';
import type { GstSetting, PriceResult, RoundingRule } from '@argiva/pricing';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { typedPriceSchema } from '../../lib/product-schema';
import { MESSAGES, NO_LONGER_FOR_SALE } from '../../lib/refusal-messages';
import type { Viewer } from '../auth/guard';
import type { AuditTransaction } from './audit';
import { findTarget, inputFrom, suggestionFrom, type LoadedTarget, type PriceTarget } from './price-target';
import { once } from './once';
import { readTarget, isRefusal, savePriceIn } from './prices';
import {
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  Refused,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';
import { savedPriceOf } from './product-reads';
import { checkBatch, checkRates, ratesOf, requestRates, readProposed, type CheckedRate, type ProposedRate, type StaleRates } from './rate-change';
import { settingsIn } from './settings';

/**
 * Reviewing the saved prices that are out of date, bulk changes to piece-rate prices, and
 * publishing many prices at once. Saving a rate, charge, rounding or GST changes no price; this is
 * where the prices follow. Nothing the person sends decides a price: only the targets, the versions
 * and final prices they saw, and any typed prices. Every price is worked out again here, and each row
 * is saved by the same code as a single price (`savePriceIn`), in its own savepoint.
 */

const MAX_PUBLISH_ROWS = 200;
/** The pieces that are for sale: a sold or withdrawn piece keeps its price and is left out. */
const FOR_SALE = ['waiting_price', 'available'] as const;

export { NO_LONGER_FOR_SALE };

interface RowBase {
  target: PriceTarget;
  /** The price version the person is looking at. */
  expectedVersion: number;
  productId: string;
  productName: string;
  productCode: string;
  /** "Size 12", "One size" or "Piece KADA-3". */
  label: string;
  shopCategoryId: string | null;
}

export interface ReviewRow extends RowBase {
  silverCategoryId: string | null;
  method: 'calculator' | 'piece_rate';
  /** The price saved now. */
  now: SavedPrice;
  /** What today's settings give (for piece rate, the saved price worked out again). */
  calculated: PriceResult;
  /** A hand-set price worked out with today's settings; null otherwise. */
  kept: PriceResult | null;
  handSet: boolean;
  /** Ticked at first: a calculated price that can be worked out, with no request waiting for it. */
  selected: boolean;
  /** A request for this size or piece is waiting for the Owner. */
  waitingRequest: boolean;
}

export interface PieceRateRow extends RowBase {
  now: SavedPrice;
  /** A request for this size or piece is waiting for the Owner. */
  waitingRequest: boolean;
}

export interface PieceRateList {
  rows: PieceRateRow[];
  rounding: RoundingRule;
  gst: GstSetting;
  /** Products priced from the weight, which have no price to type here. */
  workedOut: string[];
}

export interface PublishRow {
  target: PriceTarget;
  expectedVersion: number;
  /** The final price (with GST) the person saw for what they are publishing. */
  expectedFinalPaise: number;
  /** A hand-set price to keep, or a price typed in bulk; left out, the calculated price is taken. */
  typedPricePaise?: number | undefined;
}

type Skipped = { target: PriceTarget; name: string; message: string };

/**
 * Every priced size and for-sale piece of a product that is not archived, with what its price is
 * worked out from, in a fixed number of queries.
 */
async function readPriced(tx: AuditTransaction) {
  const settings = await settingsIn(tx);
  const products = await tx.select().from(catalogProducts).where(ne(catalogProducts.state, 'archived'));
  const productIds = products.map((product) => product.id);
  if (!productIds.length) return { settings, products, items: [] as Item[], silver: new Map<string, typeof silverCategories.$inferSelect>(), waiting: new Set<string>() };
  const silver = new Map((await tx.select().from(silverCategories)).map((category) => [category.id, category]));
  const sizeRows = await tx
    .select({ size: catalogProductSizes, label: sizeValues.label })
    .from(catalogProductSizes)
    .leftJoin(sizeValues, eq(sizeValues.id, catalogProductSizes.sizeValueId))
    .where(inArray(catalogProductSizes.productId, productIds));
  const pieces = await tx
    .select()
    .from(catalogPieces)
    .where(and(inArray(catalogPieces.productId, productIds), inArray(catalogPieces.state, FOR_SALE)));
  const requests = await tx
    .select({ targetType: changeRequests.targetType, targetId: changeRequests.targetId })
    .from(changeRequests)
    .where(and(eq(changeRequests.status, 'pending'), inArray(changeRequests.targetType, ['size_price', 'piece_price'])));
  const waiting = new Set(requests.map((request) => `${request.targetType === 'size_price' ? 'size' : 'piece'}:${request.targetId}`));

  const productById = new Map(products.map((product) => [product.id, product]));
  const sizeById = new Map(sizeRows.map(({ size }) => [size.id, size]));
  const items: Item[] = [];
  for (const { size, label } of sizeRows) {
    const product = productById.get(size.productId)!;
    const price = savedPriceOf(size);
    // A calculator product tracked by piece is priced piece by piece, never by size.
    if (!price || (product.method === 'calculator' && product.tracking === 'piece')) continue;
    items.push({
      type: 'size',
      id: size.id,
      product,
      size,
      piece: null,
      priceVersion: size.priceVersion,
      price,
      label: label ? `Size ${label}` : 'One size',
    });
  }
  for (const piece of pieces) {
    const price = savedPriceOf(piece);
    if (!price) continue;
    items.push({
      type: 'piece',
      id: piece.id,
      product: productById.get(piece.productId)!,
      size: sizeById.get(piece.sizeId)!,
      piece,
      priceVersion: piece.priceVersion,
      price,
      label: `Piece ${piece.code}`,
    });
  }
  items.sort(
    (a, b) =>
      a.product.name.toLowerCase().localeCompare(b.product.name.toLowerCase()) ||
      a.product.code.localeCompare(b.product.code) ||
      Number(a.type === 'piece') - Number(b.type === 'piece') ||
      a.label.localeCompare(b.label, undefined, { numeric: true }),
  );
  return { settings, products, items, silver, waiting };
}

type Item = LoadedTarget & { price: SavedPrice };

const base = (item: Item): RowBase => ({
  target: { type: item.type, id: item.id },
  expectedVersion: item.priceVersion,
  productId: item.product.id,
  productName: item.product.name,
  productCode: item.product.code,
  label: item.label,
  shopCategoryId: item.product.categoryId,
});

/** The rows of the review: saved prices that differ from what they would be today. */
function reviewRows({ settings, items, silver, waiting }: Awaited<ReturnType<typeof readPriced>>): ReviewRow[] {
  const rows: ReviewRow[] = [];
  for (const item of items) {
    const { product, price } = item;
    const context = {
      rounding: settings.rounding,
      gst: settings.gst,
      silver: product.silverCategoryId ? (silver.get(product.silverCategoryId) ?? null) : null,
    };
    // For piece rate the saved price before GST is the typed price.
    const reviewed = reviewPrice(price, inputFrom(context, item, product.method === 'piece_rate' ? price.beforeGstPaise : undefined));
    if (!reviewed.listed) continue;
    rows.push({
      ...base(item),
      silverCategoryId: product.silverCategoryId,
      method: product.method,
      now: price,
      // The calculator's reason is put in plain words, as when suggesting a price.
      calculated: product.method === 'calculator' ? suggestionFrom(context, item) : reviewed.calculated,
      kept: reviewed.kept,
      handSet: reviewed.handSet,
      // Publishing the defaults must not quietly replace somebody's waiting request.
      selected: reviewed.selected && !waiting.has(`${item.type}:${item.id}`),
      waitingRequest: waiting.has(`${item.type}:${item.id}`),
    });
  }
  return rows;
}

/**
 * Saved prices that are out of date, for the Owner and a Manager, with whether GST is on now. With
 * `proposed` rates, the rows are what they would be if those rates were saved; nothing is stored.
 */
export async function listPriceReview(
  viewer: Viewer,
  input: { proposed?: ProposedRate[] | undefined } = {},
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ rows: ReviewRow[]; gst: GstSetting }> | StaleRates> {
  type Listed = PricingResult<{ rows: ReviewRow[]; gst: GstSetting }>;
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  const proposed = readProposed(input.proposed);
  if (isRefusal(proposed)) return proposed;
  return inTransaction<Listed>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.price');
    // Every price change holds this lock, so everything is read as one moment.
    await takePricingLock(tx);
    const rates = ratesOf(await checkRates(tx, proposed));
    const priced = await readPriced(tx);
    for (const [id, ratePaisePerGram] of rates) priced.silver.set(id, { ...priced.silver.get(id)!, ratePaisePerGram });
    return { ok: true, rows: reviewRows(priced), gst: priced.settings.gst };
  });
}

/** How many prices are out of date, for Today. */
export async function countPriceReview(
  viewer: Viewer,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ count: number }>> {
  const listed = await listPriceReview(viewer, {}, deps);
  return listed.ok ? { ok: true, count: listed.rows.length } : listed;
}

/** The saved prices of piece-rate products that can be changed in bulk, with today's rounding rule and GST. */
export async function listPieceRatePrices(
  viewer: Viewer,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<PieceRateList>> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  return inTransaction<PricingResult<PieceRateList>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.price');
    await takePricingLock(tx);
    const { settings, products, items, waiting } = await readPriced(tx);
    const rows = items
      .filter((item) => item.product.method === 'piece_rate')
      .map((item) => ({ ...base(item), now: item.price, waitingRequest: waiting.has(`${item.type}:${item.id}`) }));
    const workedOut = products.filter((product) => product.method === 'calculator').map((product) => product.id);
    return { ok: true, rows, rounding: settings.rounding, gst: settings.gst, workedOut };
  });
}

/** The rows as sent, or why the whole call is refused. A typed price is checked row by row, later. */
function readRows(rows: unknown): PublishRow[] | Extract<PricingResult, { ok: false }> {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_PUBLISH_ROWS) return refuse('invalid_details');
  const seen = new Set<string>();
  const read: PublishRow[] = [];
  for (const row of rows as unknown[]) {
    if (!row || typeof row !== 'object') return refuse('invalid_details');
    const { target, expectedVersion, expectedFinalPaise, typedPricePaise } = row as Record<string, unknown>;
    const checked = readTarget(target);
    if (isRefusal(checked)) return checked;
    if (!Number.isSafeInteger(expectedVersion) || !Number.isSafeInteger(expectedFinalPaise)) return refuse('invalid_details');
    const key = `${checked.type}:${checked.id}`;
    if (seen.has(key)) return refuse('invalid_details');
    seen.add(key);
    read.push({
      target: checked,
      expectedVersion: expectedVersion as number,
      expectedFinalPaise: expectedFinalPaise as number,
      typedPricePaise: typedPricePaise as number | undefined,
    });
  }
  return read;
}

export interface PublishInput {
  /** A UUID made once for this call and sent again on a retry (see once.ts). */
  token: string;
  rows: PublishRow[];
  /** A Manager's rate change: the rates the prices are worked out at, asked for with them. */
  proposed?: ProposedRate[] | undefined;
  /** A UUID the screen makes once for all the chunks of one batch; needed with `proposed`. */
  batchId?: string | undefined;
}

type Published = { ok: true; mode: 'applied' | 'requested'; done: number; skipped: Skipped[] };

/**
 * Saves the prices of the rows the person ticked: applied at once for an Owner, one request per row
 * for a Manager, who may also send the rates they are worked out at. Each row is worked out again and
 * saved on its own, as `savePrice` would; a row that is out of date, refused or unchanged is skipped
 * and named, and the rest go ahead. A rate that changed meanwhile refuses the whole call. At most 200.
 */
export async function publishPrices(
  viewer: Viewer,
  input: PublishInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<Omit<Published, 'ok'>> | StaleRates> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const read = readRows(input.rows);
  if ('ok' in read) return read;
  const proposed = readProposed(input.proposed);
  if (isRefusal(proposed)) return proposed;
  if (input.batchId === undefined ? proposed.length > 0 : !isId(input.batchId)) return refuse('invalid_details');
  const batchId = input.batchId?.toLowerCase();

  return inTransaction<PricingResult<Omit<Published, 'ok'>>>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.price');
    const mode = changeMode(actor.role);
    if (mode === 'none') stop('forbidden');
    // The Owner saves rates with `saveRates`, before publishing.
    if (mode === 'apply' && proposed.length) stop('forbidden');
    await takePricingLock(tx);
    return once<Published>(tx, { token: input.token, userId: actor.id, action: 'prices.publish' }, async () => {
      const checked: CheckedRate[] = await checkRates(tx, proposed);
      const batch = mode === 'request' ? batchId : undefined;
      const toAsk = batch ? await checkBatch(tx, checked, batch, actor.id) : [];
      const saver = { id: actor.id, mode, rates: ratesOf(checked), batchId: batch };
      const skipped: Skipped[] = [];
      let done = 0;
      let asked = false;
      for (const row of read) {
        const loaded = await findTarget(tx, row.target);
        if (!loaded) {
          skipped.push({ target: row.target, name: 'An item that no longer exists', message: MESSAGES.not_found });
          continue;
        }
        try {
          // A refusal undoes only this row; anything else undoes the whole call.
          const saved = await tx.transaction(async (savepoint) => {
            const typed = typedPriceSchema.safeParse(row.typedPricePaise);
            if (!typed.success) stop('invalid_price');
            if (loaded.piece && !(FOR_SALE as readonly string[]).includes(loaded.piece.state)) stop('stale', NO_LONGER_FOR_SALE);
            // Piece rate has no suggestion: leaving the price out keeps the saved one, as GST or rounding now work it out.
            const price = typed.data ?? (loaded.product.method === 'piece_rate' ? loaded.price?.beforeGstPaise : undefined);
            return savePriceIn(savepoint, saver, loaded, row.expectedVersion, price, { finalPaise: row.expectedFinalPaise });
          });
          done += 1;
          asked ||= saved.status === 'requested';
        } catch (error) {
          if (!(error instanceof Refused)) throw error;
          skipped.push({ target: row.target, name: `${loaded.product.name}, ${loaded.label}`, message: error.refusal.message });
        }
      }
      // Only with a price to go with them: a rate asked for alone would replace a colleague's for nothing.
      if (batch && asked) await requestRates(tx, toAsk, batch, actor.id);
      return { ok: true, mode: mode === 'apply' ? 'applied' : 'requested', done, skipped };
    });
  });
}
