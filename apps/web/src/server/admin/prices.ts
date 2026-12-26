import { catalogPieces, catalogProductSizes, changeRequests, type ChangeValues } from '@argiva/db';
import {
  changeMode,
  givesSizePriceToPieces,
  isSamePrice,
  requestDiffers,
  stateAfterPricing,
  workOutPrice,
  type SavedPrice,
} from '@argiva/domain';
import type { PriceResult } from '@argiva/pricing';
import { and, eq, inArray, isNull, notExists, sql } from 'drizzle-orm';
import { typedPriceSchema } from '../../lib/product-schema';
import { OWN_REQUEST_WAITING, PRICE_CHANGED_MESSAGE } from '../../lib/refusal-messages';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditTransaction } from './audit';
import {
  findTarget,
  inputFrom,
  loadTarget,
  priceContext,
  REQUEST_TYPE,
  suggestionFrom,
  unpriceable,
  workOut,
  type LoadedTarget,
  type PriceTarget,
  type PriceTargetType,
  type ProposedRates,
} from './price-target';
import {
  auditSuperseded,
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  withdrawOwnRequest,
  type PricingDeps,
  type PricingRefusal,
  type PricingResult,
  type SaveResult,
} from './pricing-shared';
import { findRow } from './product-reads';
import { supersedePriceRequests, touchProduct } from './product-writes';
import { requestedPrice } from './saved-price';

/**
 * Prices of sizes and pieces. The Owner's price applies at once; a Manager's becomes a request that
 * the Owner approves (change-requests.ts); a Catalog Editor cannot set one. Only the typed price, the
 * target and the price version the person saw come in: everything else is read here, and worked out
 * again when a request is approved. `priceVersion` goes up whenever the saved price changes; stock and
 * state changes leave it alone, so restocking or selling never cancels a waiting price.
 */

export type { PriceTarget } from './price-target';

export interface SavePriceInput {
  target: PriceTarget;
  /** The `priceVersion` of the size or piece the person was looking at. */
  expectedVersion: number;
  /** Left out to take the suggestion. Required for piece rate. */
  typedPricePaise?: number | undefined;
}

/** What a price request records; `basisKey` says what the price was worked out from. */
export interface PriceRequestValues {
  name: string;
  productId: string;
  price: SavedPrice;
  basisKey: string;
}

export function readTarget(target: unknown): PriceTarget | PricingRefusal {
  if (!target || typeof target !== 'object') return refuse('invalid_details');
  const { type, id } = target as Record<string, unknown>;
  if (type !== 'size' && type !== 'piece') return refuse('invalid_details');
  if (!isId(id)) return refuse('not_found');
  return { type, id: id.toLowerCase() };
}

export const isRefusal = (value: object): value is PricingRefusal => 'ok' in value && value.ok === false;

/** Stops if no price may be set on this target. */
function checkPriceable(loaded: LoadedTarget): void {
  const reason = unpriceable(loaded);
  if (reason) stop(reason);
}

/** What the calculator gives for this size or piece now, without a typed price. Owner and Manager. */
export async function suggestPrice(
  viewer: Viewer,
  target: PriceTarget,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ result: PriceResult }>> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  const read = readTarget(target);
  if (isRefusal(read)) return read;
  return inTransaction<PricingResult<{ result: PriceResult }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.price');
    const loaded = await loadTarget(tx, read);
    checkPriceable(loaded);
    return { ok: true, result: suggestionFrom(await priceContext(tx, loaded.product), loaded) };
  });
}

/**
 * The suggestion for every size or piece of a product that can be priced now, by its id, read in one
 * go. Each is what `suggestPrice` would give. Sold and withdrawn pieces are left out; a piece-rate or
 * archived product has none. Owner and Manager.
 */
export async function suggestPrices(
  viewer: Viewer,
  productId: string,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ results: Record<string, PriceResult> }>> {
  type Suggested = PricingResult<{ results: Record<string, PriceResult> }>;
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  if (!isId(productId)) return refuse('not_found');
  return inTransaction<Suggested>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.price');
    const product = await findRow(tx, productId);
    if (product.method !== 'calculator' || product.state === 'archived') return { ok: true, results: {} };
    const context = await priceContext(tx, product);
    const sizes = await tx.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, productId));
    // A calculator product tracked by piece is priced piece by piece, otherwise size by size.
    const targets =
      product.tracking === 'count'
        ? sizes.map((size) => ({ id: size.id, size, piece: null }))
        : (
            await tx
              .select()
              .from(catalogPieces)
              .where(and(eq(catalogPieces.productId, productId), inArray(catalogPieces.state, ['waiting_price', 'available'])))
          ).map((piece) => ({ id: piece.id, size: sizes.find((size) => size.id === piece.sizeId)!, piece }));
    return {
      ok: true,
      results: Object.fromEntries(targets.map(({ id, size, piece }) => [id, suggestionFrom(context, { product, size, piece })])),
    };
  });
}

const priceColumns = (price: SavedPrice, actorId: string) => ({
  priceBeforeGstPaise: price.beforeGstPaise,
  priceFinalPaise: price.finalPaise,
  priceHandSet: price.handSet,
  priceInput: price.input,
  pricedBy: actorId,
  pricedAt: sql`now()`,
});

/**
 * The pieces a size price goes to: waiting for a price, with none of their own saved or asked for. A
 * piece with its own request waits for the Owner's answer to that.
 */
export const takesSizePrice = (tx: AuditTransaction, sizeId: string) =>
  and(
    eq(catalogPieces.sizeId, sizeId),
    eq(catalogPieces.state, 'waiting_price'),
    isNull(catalogPieces.priceInput),
    notExists(
      tx
        .select({ id: changeRequests.id })
        .from(changeRequests)
        .where(
          and(
            eq(changeRequests.targetType, 'piece_price'),
            eq(changeRequests.targetId, catalogPieces.id),
            eq(changeRequests.status, 'pending'),
          ),
        ),
    ),
  );

/**
 * Saves the price on the target, only at the price version that was read, and records it. A piece
 * waiting for a price becomes available; one sold or withdrawn stays so. A size price of a piece-rate
 * product tracked by piece also goes to that size's pieces waiting for one (plan decision 2); pieces
 * with a price, or a request for one, keep theirs. Returns the new price version.
 */
export async function applyPrice(
  tx: AuditTransaction,
  loaded: LoadedTarget,
  price: SavedPrice,
  actorId: string,
  request?: { requestId: string; requestedBy: string },
): Promise<number> {
  const columns = priceColumns(price, actorId);
  const targetType = REQUEST_TYPE[loaded.type];
  let priceVersion: number | undefined;
  let pricedPieces: { id: string; priceVersion: number }[] = [];
  if (loaded.piece) {
    const state = stateAfterPricing(loaded.piece.state);
    const [updated] = await tx
      .update(catalogPieces)
      .set({
        ...columns,
        state,
        priceVersion: sql`${catalogPieces.priceVersion} + 1`,
        // `version` guards the state, so it goes up only when the state changes.
        ...(state === loaded.piece.state ? {} : { version: sql`${catalogPieces.version} + 1` }),
      })
      .where(and(eq(catalogPieces.id, loaded.id), eq(catalogPieces.priceVersion, loaded.priceVersion)))
      .returning({ priceVersion: catalogPieces.priceVersion });
    priceVersion = updated?.priceVersion;
  } else {
    const [updated] = await tx
      .update(catalogProductSizes)
      .set({ ...columns, priceVersion: sql`${catalogProductSizes.priceVersion} + 1` })
      .where(and(eq(catalogProductSizes.id, loaded.id), eq(catalogProductSizes.priceVersion, loaded.priceVersion)))
      .returning({ priceVersion: catalogProductSizes.priceVersion });
    priceVersion = updated?.priceVersion;
    if (priceVersion !== undefined && givesSizePriceToPieces('size', loaded.product)) {
      pricedPieces = await tx
        .update(catalogPieces)
        .set({
          ...columns,
          state: 'available',
          priceVersion: sql`${catalogPieces.priceVersion} + 1`,
          version: sql`${catalogPieces.version} + 1`,
        })
        .where(takesSizePrice(tx, loaded.id))
        .returning({ id: catalogPieces.id, priceVersion: catalogPieces.priceVersion });
    }
  }
  if (priceVersion === undefined) stop('stale');
  // A price saved now takes the place of any still waiting for this target.
  await supersedePriceRequests(tx, targetType, [loaded.id], actorId);
  const productId = loaded.product.id;
  await recordAudit(tx, {
    userId: actorId,
    action: 'price.saved',
    entityType: loaded.type === 'size' ? 'product_size' : 'piece',
    entityId: loaded.id,
    details: {
      productId,
      targetType,
      priceVersion,
      fromFinalPaise: loaded.price?.finalPaise ?? null,
      toFinalPaise: price.finalPaise,
      beforeGstPaise: price.beforeGstPaise,
      handSet: price.handSet,
      input: JSON.stringify(price.input),
      pricedPieces: pricedPieces.length,
      ...request,
    },
  });
  for (const piece of pricedPieces) {
    await recordAudit(tx, {
      userId: actorId,
      action: 'price.saved',
      entityType: 'piece',
      entityId: piece.id,
      details: { productId, targetType: 'piece_price', priceVersion: piece.priceVersion, fromSize: loaded.id, toFinalPaise: price.finalPaise },
    });
  }
  return priceVersion;
}

/** Records a Manager's price as a request, replacing any request still waiting for the target. */
async function requestPrice(
  tx: AuditTransaction,
  loaded: LoadedTarget,
  price: SavedPrice,
  basisKey: string,
  actorId: string,
  batchId?: string,
): Promise<string> {
  const targetType = REQUEST_TYPE[loaded.type];
  const replaced = await tx
    .update(changeRequests)
    .set({ status: 'superseded', decidedAt: sql`now()` })
    .where(and(eq(changeRequests.targetType, targetType), eq(changeRequests.targetId, loaded.id), eq(changeRequests.status, 'pending')))
    .returning({ id: changeRequests.id });
  const after: PriceRequestValues = { name: loaded.product.name, productId: loaded.product.id, price, basisKey };
  const [request] = await tx
    .insert(changeRequests)
    .values({
      targetType,
      targetId: loaded.id,
      baseVersion: loaded.priceVersion,
      before: loaded.price as ChangeValues | null,
      after: after as unknown as ChangeValues,
      requestedBy: actorId,
      batchId: batchId ?? null,
    })
    .returning({ id: changeRequests.id });
  const requestId = request!.id;
  await auditSuperseded(
    tx,
    replaced.map((row) => row.id),
    actorId,
    { replacedBy: requestId, targetType, itemId: loaded.id },
  );
  await recordAudit(tx, {
    userId: actorId,
    action: 'change_request.created',
    entityType: 'change_request',
    entityId: requestId,
    details: {
      targetType,
      itemId: loaded.id,
      baseVersion: loaded.priceVersion,
      from: loaded.price ? JSON.stringify(loaded.price) : null,
      to: JSON.stringify(after),
    },
  });
  return requestId;
}

/** What `savePriceIn` needs of the person: who, and whether the price applies or is asked for. */
export interface PriceSaver {
  id: string;
  mode: 'apply' | 'request';
  /** A Manager's rate change: rates to work the price out with, not saved yet. */
  rates?: ProposedRates | undefined;
  /** The batch a request belongs to. */
  batchId?: string | undefined;
}

/**
 * Saves the price of one loaded size or piece inside the caller's transaction, which holds the
 * pricing lock: applied for `apply`, recorded as a request for `request`. Used for one price
 * (`savePrice`) and for many (publishPrices). With `seen` (many at once, where the person was looking
 * at a list), a price already the same is "nothing changed" whatever the version, and otherwise a
 * changed version or a final price other than the one seen is refused as out of date.
 */
export async function savePriceIn(
  tx: AuditTransaction,
  saver: PriceSaver,
  loaded: LoadedTarget,
  expectedVersion: number,
  typed: number | undefined,
  seen?: { finalPaise: number },
): Promise<Extract<SaveResult, { ok: true }>> {
  const { mode } = saver;
  checkPriceable(loaded);
  if (!seen && loaded.priceVersion !== expectedVersion) stop('stale');
  const worked = await workOut(tx, loaded, typed, saver.rates);
  const same = worked.ok && loaded.price !== null && isSamePrice(loaded.price, worked.price, worked.basisKey);
  if (seen && !same && (loaded.priceVersion !== expectedVersion || (worked.ok && worked.price.finalPaise !== seen.finalPaise))) {
    stop('stale', PRICE_CHANGED_MESSAGE);
  }
  if (!worked.ok) stop('no_price', worked.reason);
  const { price, basisKey } = worked;
  if (same) {
    if (mode !== 'request') stop('nothing_changed');
    // A Manager sending the price in use takes back their own waiting request, and nobody else's.
    return withdrawOwnRequest(tx, REQUEST_TYPE[loaded.type], loaded.id, saver.id);
  }
  if (mode === 'apply') {
    const version = await applyPrice(tx, loaded, price, saver.id);
    // With `seen`, many products are being repriced at once (see `touchProduct`).
    if (!seen) await touchProduct(tx, loaded.product.id, saver.id);
    return { ok: true, status: 'applied', id: loaded.id, version };
  }
  // Asking again for what the person already asked for changes nothing: their first request stays.
  // Unless it is asked for in another batch: it then moves there, to be decided with that batch's rate.
  const own = await tx
    .select({ after: changeRequests.after, batchId: changeRequests.batchId })
    .from(changeRequests)
    .where(
      and(
        eq(changeRequests.targetType, REQUEST_TYPE[loaded.type]),
        eq(changeRequests.targetId, loaded.id),
        eq(changeRequests.status, 'pending'),
        eq(changeRequests.requestedBy, saver.id),
      ),
    );
  for (const { after, batchId } of own) {
    if (saver.batchId && batchId !== saver.batchId) continue;
    const stored = requestedPrice(after);
    const storedKey = (after as Partial<PriceRequestValues> | null)?.basisKey;
    if (stored && typeof storedKey === 'string' && !requestDiffers({ price: stored, basisKey: storedKey }, worked)) {
      stop('nothing_changed', OWN_REQUEST_WAITING);
    }
  }
  return { ok: true, status: 'requested', requestId: await requestPrice(tx, loaded, price, basisKey, saver.id, saver.batchId) };
}

/**
 * Saves the price of a size or piece: applied at once for an Owner, recorded as a request for a
 * Manager, refused for anyone else. Without `typedPricePaise` the suggestion is taken.
 */
export async function savePrice(viewer: Viewer, input: SavePriceInput, deps: PricingDeps = defaultDeps()): Promise<SaveResult> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const target = readTarget(input.target);
  if (isRefusal(target)) return target;
  const { expectedVersion } = input;
  if (!Number.isSafeInteger(expectedVersion)) return refuse('invalid_details');
  const typed = typedPriceSchema.safeParse(input.typedPricePaise);
  if (!typed.success) return refuse('invalid_price');

  return inTransaction<SaveResult>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.price');
    // The current role decides whether this is a change or a request.
    const mode = changeMode(actor.role);
    if (mode === 'none') stop('forbidden');
    await takePricingLock(tx);
    return savePriceIn(tx, { id: actor.id, mode }, await loadTarget(tx, target), expectedVersion, typed.data);
  });
}

/** A request as stored, read back with today's checks. Null if it is not a usable price request. */
function storedRequest(after: unknown): { price: SavedPrice; typedPricePaise: number | undefined; basisKey: string } | null {
  const values = after as Partial<PriceRequestValues> | null;
  const price = requestedPrice(after);
  if (!values || !price || typeof values.basisKey !== 'string') return null;
  const typed = typedPriceSchema.safeParse(price.input.typedPricePaise);
  return typed.success ? { price, typedPricePaise: typed.data, basisKey: values.basisKey } : null;
}

export interface PriceRequestState {
  loaded: LoadedTarget;
  /** Approving would be refused: the price, or what it was worked out from, has changed since. */
  stale: boolean;
  /** The price worked out again now; null when it cannot be. */
  price: SavedPrice | null;
}

/** A product no price request can be approved for: it is archived. */
export const priceRequestClosed = (product: LoadedTarget['product']) => product.state === 'archived';

/**
 * The test approval applies to a price request, against the size or piece as given: read from the
 * database to approve, or as earlier approvals would leave it for the preview. Writes nothing.
 * `contextOf` is asked only when the price has to be worked out again.
 */
export async function judgePriceRequest(
  loaded: Pick<LoadedTarget, 'type' | 'product' | 'size' | 'piece' | 'priceVersion'>,
  request: { baseVersion: number; after: unknown },
  contextOf: () => ReturnType<typeof priceContext>,
): Promise<Omit<PriceRequestState, 'loaded'>> {
  const stored = storedRequest(request.after);
  if (!stored || unpriceable(loaded) || loaded.priceVersion !== request.baseVersion) return { stale: true, price: null };
  const worked = workOutPrice(inputFrom(await contextOf(), loaded, stored.typedPricePaise));
  if (!worked.ok) return { stale: true, price: null };
  return { stale: requestDiffers(stored, worked), price: worked.price };
}

/**
 * How a waiting price request stands now. Null when its size or piece no longer exists. `rates` are
 * for listing a batch's price beside the new rate that waits with it; approving never passes them.
 */
export async function priceRequestState(
  tx: AuditTransaction,
  request: { targetType: string; targetId: string | null; baseVersion: number; after: unknown },
  type: PriceTargetType,
  rates?: ProposedRates,
): Promise<PriceRequestState | null> {
  if (!request.targetId) return null;
  const loaded = await findTarget(tx, { type, id: request.targetId });
  if (!loaded) return null;
  return { loaded, ...(await judgePriceRequest(loaded, request, () => priceContext(tx, loaded.product, rates))) };
}
