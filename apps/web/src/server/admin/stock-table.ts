import { catalogProductSizes } from '@argiva/db';
import { can, changeMode, mayEditDetails } from '@argiva/domain';
import { eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { MAX_SIZE_VALUES } from '../../lib/pricing-limits';
import { quantitySchema, typedPriceSchema, weightSchema, type TickedSizes } from '../../lib/product-schema';
import { OTHERS_REQUEST_WAITING } from '../../lib/refusal-messages';
import type { Viewer } from '../auth/guard';
import type { AuditTransaction } from './audit';
import { once } from './once';
import { loadTarget } from './price-target';
import { savePriceIn } from './prices';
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
  written,
  type PricingDeps,
  type PricingRefusal,
  type PricingResult,
} from './pricing-shared';
import { findRow, type Row } from './product-reads';
import { bumpProduct } from './product-writes';
import { changeQuantity, changeSizes, checkTickedSizes, recordSizesSaved, sameSizes } from './stock';

/**
 * One Save for the size table: every row's tick, quantity, weight and price in one transaction. It
 * adds no rule of its own: sizes and quantities are saved as `saveSizes` and `setQuantity` save them
 * (stock.ts), and a price is applied or asked for as `savePrice` does it (prices.ts).
 *
 * Each row runs in a savepoint of its own, so a row that is refused leaves the others. Inside it the
 * price has another, so a refused price leaves that row's stock saved, except where the row's new
 * weight removed a price: then nothing of the row is saved, so that no size is left without one. A
 * price is only tried when its row's stock step went through.
 */

export interface StockTableRow {
  /** Null for the one size of a product without a size list. */
  sizeValueId: string | null;
  ticked: boolean;
  /** Not read for a size that is not ticked. */
  quantity: number;
  /** Only a calculator product counted by size takes one; null clears it. */
  weightCentigrams: number | null;
  /** The size's `version` as the person saw it; null for a size that was not ticked. */
  expectedVersion: number | null;
  /**
   * The size's `priceVersion` as the person saw it, sent with a new weight or an untick of a size that
   * is made: either can take the price away, and must not take one they never saw.
   */
  seenPriceVersion?: number | undefined;
  /** Left out to leave the price alone. */
  price?: {
    paise: number;
    /** The size's `priceVersion`; not read for a size this save ticks. */
    expectedVersion: number;
  } | undefined;
}

export interface SaveStockTableInput {
  productId: string;
  /** The product's version. */
  expectedVersion: number;
  /** New for each Save the person means; a retry sends it again (once.ts). */
  token: string;
  rows: StockTableRow[];
}

export type StockTableSaved = {
  /** The product's version now. */
  version: number;
  rows: { sizeValueId: string | null; ok: boolean; message?: string }[];
};

type Actor = { id: string; role: string };
type SizeRow = typeof catalogProductSizes.$inferSelect;

/** The rows with only their known fields, or null if they cannot be read. */
function readRows(input: unknown): StockTableRow[] | null {
  if (!Array.isArray(input) || !input.length || input.length > MAX_SIZE_VALUES) return null;
  const rows: StockTableRow[] = [];
  for (const sent of input) {
    if (!sent || typeof sent !== 'object') return null;
    const { sizeValueId, ticked, quantity, weightCentigrams, expectedVersion, seenPriceVersion, price } = sent as StockTableRow;
    if (sizeValueId !== null && !isId(sizeValueId)) return null;
    if (typeof ticked !== 'boolean') return null;
    if (expectedVersion !== null && !Number.isSafeInteger(expectedVersion)) return null;
    if (seenPriceVersion !== undefined && !Number.isSafeInteger(seenPriceVersion)) return null;
    if (price !== undefined && (!price || typeof price !== 'object' || !Number.isSafeInteger(price.expectedVersion))) return null;
    rows.push({
      sizeValueId: sizeValueId?.toLowerCase() ?? null,
      ticked,
      quantity,
      weightCentigrams: weightCentigrams ?? null,
      expectedVersion,
      ...(seenPriceVersion === undefined ? {} : { seenPriceVersion }),
      ...(price ? { price: { paise: price.paise, expectedVersion: price.expectedVersion } } : {}),
    });
  }
  return new Set(rows.map((row) => row.sizeValueId)).size === rows.length ? rows : null;
}

const sizesOf = (tx: AuditTransaction, productId: string): Promise<SizeRow[]> =>
  tx.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, productId));

/** A row's tick, weight and quantity. Returns null when the size is not ticked and was not. */
async function saveRowStock(tx: AuditTransaction, actor: Actor, product: Row, row: StockTableRow) {
  const { sizeValueId, ticked, price } = row;
  const existing = await sizesOf(tx, product.id);
  const current = existing.find((size) => size.sizeValueId === sizeValueId);
  // Changed, added or removed by someone else since the person looked.
  if ((current?.version ?? null) !== row.expectedVersion) stop('stale');
  if (!ticked && price) stop('invalid_sizes', 'Tick the size to give it a price.');
  if (!ticked && !current) return null;

  let weight: number | null = null;
  if (ticked) {
    if (!quantitySchema.safeParse(row.quantity).success) stop('invalid_quantity');
    if (row.weightCentigrams !== null && !weightSchema.safeParse(row.weightCentigrams).success) stop('invalid_item_weight');
    weight = row.weightCentigrams;
  }
  // A new weight clears the price worked out from the old one, and an untick takes the price with the
  // size (`changeSizes`). Where that price has changed since the person looked, or the row does not say
  // what they saw, the whole row is refused, so that nobody's newer price goes.
  if (current && (!ticked || weight !== current.weightCentigrams)) {
    const seen = [row.seenPriceVersion, price?.expectedVersion].filter((version) => version !== undefined);
    const needed = ticked ? product.method === 'calculator' : current.priceInput !== null;
    if (seen.some((version) => version !== current.priceVersion) || (!seen.length && needed)) stop('stale');
  }
  const others: TickedSizes = existing
    .filter((size) => size.sizeValueId !== sizeValueId)
    .map((size) => ({ sizeValueId: size.sizeValueId, weightCentigrams: size.weightCentigrams }));
  const wanted: TickedSizes = ticked ? [...others, { sizeValueId, weightCentigrams: weight }] : others;

  let change: { removed: SizeRow[]; cleared: SizeRow[] } = { removed: [], cleared: [] };
  const ticks = !sameSizes(existing, wanted);
  if (ticks) {
    // Ticking sizes and their weights is a change of details, as in `saveSizes`.
    if (!can(actor.role, 'products.edit') || !mayEditDetails(actor.role, product.state)) stop('forbidden');
    const labels = await checkTickedSizes(tx, product, wanted, existing);
    change = await changeSizes(tx, actor, product, existing, wanted, labels);
  }
  if (!ticked) return { ...change, changed: true, size: null, priceVersionSeen: null };

  const size = (await sizesOf(tx, product.id)).find((item) => item.sizeValueId === sizeValueId)!;
  const counted = size.quantity !== row.quantity;
  if (counted) await changeQuantity(tx, actor.id, product, size, size.version, row.quantity);
  return {
    ...change,
    changed: ticks || counted,
    size,
    // Before this save touched it: a new weight clears a price and moves its version on.
    priceVersionSeen: current?.priceVersion ?? null,
  };
}

/** A row's price, by the one path a price takes: applied for an Owner, asked for by a Manager. */
async function saveRowPrice(
  tx: AuditTransaction,
  actor: Actor,
  sizeId: string,
  price: NonNullable<StockTableRow['price']>,
  priceVersionSeen: number | null,
): Promise<void> {
  const mode = changeMode(actor.role);
  if (!can(actor.role, 'products.price') || mode === 'none') stop('forbidden');
  const typed = typedPriceSchema.safeParse(price.paise);
  if (!typed.success || typed.data === undefined) stop('invalid_price');
  // A size this save ticked had no price for anyone to have seen.
  if (priceVersionSeen !== null && price.expectedVersion !== priceVersionSeen) stop('stale');
  const loaded = await loadTarget(tx, { type: 'size', id: sizeId });
  await savePriceIn(tx, { id: actor.id, mode }, loaded, loaded.priceVersion, typed.data);
}

/** For a row whose price was refused while its stock was not: what happened, and what to do next. */
function priceRefused(refusal: PricingRefusal, stockSaved: boolean): string {
  const saved = stockSaved ? 'Stock saved. ' : '';
  if (refusal.message === OTHERS_REQUEST_WAITING) {
    return `${saved}The price you typed is the one already in use, so nothing was asked for. Someone else’s request is still waiting: tell the Owner if the price should stay.`;
  }
  if (!stockSaved) return refusal.message;
  if (refusal.reason === 'stale') {
    return `${saved}The price was not, because it was changed after you opened this page. Reload the page, then type it again.`;
  }
  return `${saved}${refusal.message}`;
}

/** One row. Returns null as the message when all of it was saved; a refusal thrown here keeps nothing. */
async function saveRow(tx: AuditTransaction, actor: Actor, product: Row, row: StockTableRow) {
  const stock = await saveRowStock(tx, actor, product, row);
  const { price } = row;
  const size = stock?.size;
  if (!price || !size) return { stock, message: null };
  const priced = await savepoint(tx, (inner) => saveRowPrice(inner, actor, size.id, price, stock.priceVersionSeen));
  if (priced.done) return { stock, message: null };
  const { refusal } = priced;
  // "Nothing changed" is the price being as asked already, except over a colleague's waiting request.
  if (refusal.reason === 'nothing_changed' && refusal.message !== OTHERS_REQUEST_WAITING) return { stock, message: null };
  if (stock.cleared.some((cleared) => cleared.priceInput !== null)) {
    stop(refusal.reason, `${refusal.message} Nothing in this row was saved, because the new weight would have removed its price.`);
  }
  return { stock, message: priceRefused(refusal, stock.changed) };
}

/** Runs `work` in a savepoint of its own: refused, it leaves nothing behind, and the refusal is returned. */
async function savepoint<T>(tx: AuditTransaction, work: (inner: AuditTransaction) => Promise<T>) {
  try {
    return { done: true as const, value: await tx.transaction(work) };
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return { done: false as const, refusal: error.refusal };
  }
}

/**
 * Saves the table. The whole call is refused only when nothing of it can be saved (the person, the
 * product or its version, the shape of what was sent); otherwise each row says how it went. A price
 * already saved, or already asked for by this person, counts as done.
 */
export async function saveStockTable(
  viewer: Viewer,
  input: SaveStockTableInput,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<StockTableSaved>> {
  type Result = PricingResult<StockTableSaved>;
  if (!mayAttempt(viewer, 'stock.edit')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const { productId, expectedVersion, token } = input;
  if (!isId(productId)) return refuse('not_found');
  if (!Number.isSafeInteger(expectedVersion) || !isId(token)) return refuse('invalid_details');
  const rows = readRows(input.rows);
  if (!rows) return refuse('invalid_sizes');
  const sent = written({ expectedVersion, rows });
  if (sent === null) return refuse('invalid_details');
  // The token stands for these rows of this product; with anything else it is refused.
  const content = createHash('sha256').update(sent).digest('hex');

  return inTransaction<Result>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'stock.edit');
    await takePricingLock(tx);
    const saved = await once(tx, { token, userId: actor.id, action: `stock.table:${productId}:${content}` }, async () => {
      const product = await findRow(tx, productId);
      if (product.state === 'archived') stop('archived');
      if (product.version !== expectedVersion) stop('stale');
      const before = await sizesOf(tx, productId);
      const removed: SizeRow[] = [];
      const cleared: SizeRow[] = [];
      const answers: StockTableSaved['rows'] = [];
      for (const row of rows) {
        const { sizeValueId } = row;
        const done = await savepoint(tx, (inner) => saveRow(inner, actor, product, row));
        if (!done.done) {
          answers.push({ sizeValueId, ok: false, message: done.refusal.message });
          continue;
        }
        const { stock, message } = done.value;
        removed.push(...(stock?.removed ?? []));
        cleared.push(...(stock?.cleared ?? []));
        answers.push(message === null ? { sizeValueId, ok: true } : { sizeValueId, ok: false, message });
      }
      let version = product.version;
      const after = await sizesOf(tx, productId);
      if (!sameSizes(before, after)) {
        version = await bumpProduct(tx, product, {}, actor.id);
        await recordSizesSaved(tx, actor.id, productId, version, { from: before, to: after, removed, cleared });
      }
      return { version, rows: answers };
    });
    return { ok: true, ...saved };
  });
}
