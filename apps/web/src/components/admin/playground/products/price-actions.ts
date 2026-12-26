/**
 * Practice prices: the Owner's applies at once, the Manager's waits for the Owner, and the Editor
 * cannot set one. Also the practice silver rate and settings, so that a waiting price can be seen to
 * go out of date and a saved price to stay as it is.
 */
import {
  can,
  canonical,
  changeMode,
  givesSizePriceToPieces,
  isSamePrice,
  priceProblem,
  requestDiffers,
  stateAfterPricing,
  waitsForSizePrice,
  workOutPrice,
  type SavedPrice,
} from '@argiva/domain';
import { calculatePrice, type GstSetting, type PriceResult, type RoundingRule } from '@argiva/pricing';
import { checkCalculable, explainPrice } from '../../../../lib/product-charges';
import { typedPriceSchema } from '../../../../lib/product-schema';
import { MESSAGES, NO_LONGER_FOR_SALE, OWN_REQUEST_WAITING, PRICE_CHANGED_MESSAGE, refusalFor, STALE_PRICE_MESSAGE } from '../../../../lib/refusal-messages';
import type { SavePriceInput } from '../../../../server/admin/prices';
import { attempt, change, dropRequests, isNameTaken, look, newId, refused, stop, touch } from './change';
import { decideOfferRequest, findOfferTarget } from './offer-actions';
import { findTarget, inputFor, missingFor, requestState, targetLabel, type Target } from './pricing';
import { gstSchema, roundingSchema, silverSchema } from './stored';
import type { Outcome, PracticeProducts, PracticeSilver, TryAs, PracticeRateRequest } from './types';

/** Stops unless a price may be set on this size or piece. */
function priceable(state: PracticeProducts, wanted: SavePriceInput['target']): Target {
  const target = findTarget(state, wanted) ?? stop('not_found');
  const problem = priceProblem(target.type, target.product);
  if (problem) stop(problem);
  return target;
}

export function applyPrice(state: PracticeProducts, { type, product, size, piece, own }: Target, price: SavedPrice): void {
  own.price = price;
  own.priceVersion += 1;
  if (piece) piece.state = stateAfterPricing(piece.state);
  else if (givesSizePriceToPieces(type, product)) {
    for (const waiting of product.pieces) {
      if (waiting.sizeId !== size.id || !waitsForSizePrice(waiting.state, waiting.price !== null)) continue;
      // Its own price is waiting for the Owner's answer.
      if (state.requests.some((request) => request.targetId === waiting.id)) continue;
      waiting.price = structuredClone(price);
      waiting.state = 'available';
      waiting.priceVersion += 1;
    }
  }
  dropRequests(state, [own.id]);
  touch(product);
}

/** What the calculator gives for this size or piece now, without a typed price. */
export function suggestPrice(
  state: PracticeProducts,
  tryAs: TryAs,
  wanted: SavePriceInput['target'],
): { ok: true; result: PriceResult } | { ok: false; message: string } {
  const looked = look(tryAs, 'products.price', () => {
    const target = priceable(state, wanted);
    return explainPrice(calculatePrice(inputFor(state, target)), missingFor(state, target));
  });
  return looked.ok ? { ok: true, result: looked.value } : looked;
}

/** What a person saw in a list of prices when they chose to publish one. */
interface Seen {
  expectedVersion: number;
  finalPaise: number;
}

/**
 * Saves or asks for the price of one target on the copy being changed, as the real `savePriceIn` does.
 * With `seen` (the person was looking at a list), a price already the same is "nothing changed"
 * whatever the version, and otherwise a changed version or a final price other than the one seen is
 * refused as out of date.
 */
function setPrice(
  next: PracticeProducts,
  mode: 'apply' | 'request',
  target: Target,
  typed: number | undefined,
  seen?: Seen,
  /** A Manager's batch: the price is worked out with its rates and the request carries its id. */
  batch?: PublishBatch,
) {
  const worked = workOutPrice(inputFor(batch ? withRates(next, batch.rates) : next, target, typed));
  const { own } = target;
  const same = worked.ok && own.price !== null && isSamePrice(own.price, worked.price, worked.basisKey);
  if (seen && !same && (own.priceVersion !== seen.expectedVersion || (worked.ok && worked.price.finalPaise !== seen.finalPaise))) {
    stop('stale', PRICE_CHANGED_MESSAGE);
  }
  if (!worked.ok) stop('no_price', missingFor(next, target) ?? worked.reason);
  const { price, basisKey } = worked;
  if (same) {
    // The Manager sending the price in use takes back the request waiting for it.
    if (mode !== 'request' || !next.requests.some((request) => request.targetId === own.id)) stop('nothing_changed');
    dropRequests(next, [own.id]);
    return { status: 'withdrawn' } as const;
  }
  if (mode === 'apply') {
    applyPrice(next, target, price);
    return { status: 'applied' } as const;
  }
  // Asking again for what is already waiting changes nothing: the first request stays.
  const waiting = next.requests.find((request) => request.targetId === own.id);
  // As on the server, a request of another batch is filed again, into this one.
  const elsewhere = batch !== undefined && waiting?.batchId !== batch.batchId;
  if (waiting && !elsewhere && !requestDiffers({ price: waiting.price, basisKey: waiting.basisKey }, worked)) stop('nothing_changed', OWN_REQUEST_WAITING);
  dropRequests(next, [own.id]);
  next.requests.push({
    id: newId(),
    productId: target.product.id,
    type: target.type,
    targetId: own.id,
    baseVersion: own.priceVersion,
    before: structuredClone(own.price),
    price,
    basisKey,
    createdAt: new Date().toISOString(),
    ...(batch ? { batchId: batch.batchId } : {}),
  });
  return { status: 'requested' } as const;
}

/** The new rates waiting that can still be applied, by silver category id. */
export function waitingRates(state: PracticeProducts): Map<string, number> {
  return new Map(
    state.rateRequests.flatMap((request) => {
      const current = state.silver.find((one) => one.id === request.silverCategoryId);
      const usable = current && (current.version ?? 1) === request.baseVersion && current.ratePaisePerGram !== request.ratePaisePerGram;
      return usable ? [[request.silverCategoryId, request.ratePaisePerGram] as const] : [];
    }),
  );
}

/** The practice as it would be with these silver rates saved. */
export function withRates(state: PracticeProducts, rates: ReadonlyMap<string, number>): PracticeProducts {
  if (!rates.size) return state;
  return { ...state, silver: state.silver.map((one) => ({ ...one, ratePaisePerGram: rates.get(one.id) ?? one.ratePaisePerGram })) };
}

export interface PublishBatch {
  batchId: string;
  /** The proposed rates the prices are worked out at. */
  rates: ReadonlyMap<string, number>;
}

/** Puts a category in its place, moving its version on as the real save does. */
function putSilver(next: PracticeProducts, at: number, silver: PracticeSilver): void {
  const old = next.silver[at];
  const now = new Date().toISOString();
  const rateAt = old && old.ratePaisePerGram === silver.ratePaisePerGram ? old.rateAt : now;
  const saved = { ...silver, version: (old ? (old.version ?? 1) : 0) + 1, updatedAt: now, ...(rateAt ? { rateAt } : {}) };
  if (at < 0) next.silver.push(saved);
  else next.silver[at] = saved;
  // A saved category sets aside whatever was asked for it.
  next.rateRequests = next.rateRequests.filter((one) => one.silverCategoryId !== silver.id);
}

/** The Owner's new rates, each saved as a category save. A rate the same as the saved one is not counted. */
export function saveRates(state: PracticeProducts, tryAs: TryAs, rates: ReadonlyMap<string, number>): Outcome & { saved?: number } {
  if (changeMode(tryAs) !== 'apply') return refused('forbidden');
  let saved = 0;
  const outcome = change(state, tryAs, 'pricing.edit', (next) => {
    for (const [id, ratePaisePerGram] of rates) {
      const at = next.silver.findIndex((one) => one.id === id);
      const current = next.silver[at] ?? stop('not_found');
      if (current.ratePaisePerGram === ratePaisePerGram) continue;
      putSilver(next, at, { ...current, ratePaisePerGram });
      saved += 1;
    }
  });
  return outcome.ok ? { ...outcome, saved } : outcome;
}

/** Without `typedPricePaise` the suggestion is taken. */
export function savePrice(
  state: PracticeProducts,
  tryAs: TryAs,
  input: Omit<SavePriceInput, 'expectedVersion'>,
): Outcome {
  const typed = typedPriceSchema.safeParse(input.typedPricePaise);
  const mode = changeMode(tryAs);
  if (mode === 'none') return refused('forbidden');
  if (!typed.success) return refused('invalid_price');
  return change(state, tryAs, 'products.price', (next) => setPrice(next, mode, priceable(next, input.target), typed.data));
}

/** The most prices published at once. The real service holds the same limit. */
const MAX_PUBLISH = 200;
/** The pieces that are for sale: a sold or withdrawn piece keeps its price and is left out. */
const FOR_SALE: readonly string[] = ['waiting_price', 'available'];

export interface PublishRow {
  target: SavePriceInput['target'];
  /** The price version the person was looking at. */
  expectedVersion: number;
  /** The final price they saw for what they are publishing. */
  expectedFinalPaise: number;
  /** A typed price to keep, or one typed in bulk; left out, the calculated price is taken. */
  typedPricePaise?: number | undefined;
}

/**
 * Saves the prices of the rows the person ticked: at once for the Owner, one request per row for a
 * Manager. Each row is worked out again and saved on its own, as `savePrice` would; a row that is out
 * of date, refused or unchanged is skipped and named, and the rest go ahead. At most 200.
 */
export function publishPrices(state: PracticeProducts, tryAs: TryAs, rows: PublishRow[], batch?: PublishBatch): Outcome {
  const mode = changeMode(tryAs);
  if (mode === 'none') return refused('forbidden');
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_PUBLISH) return refused('invalid_details');
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.target?.type}:${row.target?.id}`;
    if (!Number.isSafeInteger(row.expectedVersion) || !Number.isSafeInteger(row.expectedFinalPaise) || seen.has(key)) {
      return refused('invalid_details');
    }
    seen.add(key);
  }
  const asked = mode === 'request' ? batch : undefined;
  return change(state, tryAs, 'products.price', (next) => {
    const skipped: NonNullable<Extract<Outcome, { ok: true }>['publish']>['skipped'] = [];
    let done = 0;
    for (const row of rows) {
      if (!findTarget(next, row.target)) {
        skipped.push({ target: row.target, name: 'An item that no longer exists', message: MESSAGES.not_found });
        continue;
      }
      // A refusal undoes only this row.
      const trial = structuredClone(next);
      const target = findTarget(trial, row.target)!;
      const name = `${target.product.name}, ${targetLabel(trial, target)}`;
      const result = attempt(() => {
        const typed = typedPriceSchema.safeParse(row.typedPricePaise);
        if (!typed.success) stop('invalid_price');
        if (target.piece && !FOR_SALE.includes(target.piece.state)) stop('stale', NO_LONGER_FOR_SALE);
        priceable(trial, row.target);
        // Piece rate has no suggestion: leaving the price out keeps the saved price, as GST or rounding now work it out.
        const price = typed.data ?? (target.product.method === 'piece_rate' ? target.own.price?.beforeGstPaise : undefined);
        setPrice(trial, mode, target, price, { expectedVersion: row.expectedVersion, finalPaise: row.expectedFinalPaise }, asked);
      });
      if (result.ok) {
        Object.assign(next, trial);
        done += 1;
      } else {
        skipped.push({ target: row.target, name, message: result.message });
      }
    }
    // Only with a price to go with them: a rate asked for alone would replace a colleague's for nothing.
    if (asked && done) requestRates(next, asked);
    return { publish: { mode: mode === 'apply' ? 'applied' : 'requested', done, skipped } };
  });
}

/** Asks for the batch's rates once, in place of any rate already waiting for that category. */
function requestRates(next: PracticeProducts, { batchId, rates }: PublishBatch): void {
  for (const [silverCategoryId, ratePaisePerGram] of rates) {
    const current = next.silver.find((one) => one.id === silverCategoryId);
    if (!current || current.ratePaisePerGram === ratePaisePerGram) continue;
    const waiting = next.rateRequests;
    if (waiting.some((one) => one.batchId === batchId && one.silverCategoryId === silverCategoryId)) continue;
    next.rateRequests = [
      ...waiting.filter((one) => one.silverCategoryId !== silverCategoryId),
      {
        id: newId(),
        batchId,
        silverCategoryId,
        baseVersion: current.version ?? 1,
        before: current.ratePaisePerGram,
        ratePaisePerGram,
        createdAt: new Date().toISOString(),
      },
    ];
  }
}

const DECIDE_TOGETHER = 'Approve these together: they use a new silver rate.';
const RATE_HAS_PRICES = 'Decide this rate together with its prices: they are waiting with it.';

/** Saves the rate a batch asked for. False, changing nothing, if it cannot be applied as asked. */
export function applyRateRequest(next: PracticeProducts, request: PracticeRateRequest): boolean {
  const at = next.silver.findIndex((one) => one.id === request.silverCategoryId);
  const current = next.silver[at];
  if (!current) return false;
  if (current.ratePaisePerGram !== request.ratePaisePerGram) {
    if ((current.version ?? 1) !== request.baseVersion || checkCalculable(current.lines, request.ratePaisePerGram)) return false;
    // Saving the category sets the waiting request aside.
    putSilver(next, at, { ...current, ratePaisePerGram: request.ratePaisePerGram });
  }
  next.rateRequests = next.rateRequests.filter((one) => one.id !== request.id);
  return true;
}

/**
 * Decides one waiting request, a price, an offer or a batch's rate, on the copy being changed.
 * `alone`: not with the rest of its batch, so a batch's rate and the prices waiting on it are refused
 * as the server refuses them.
 */
export function decideOne(next: PracticeProducts, requestId: string, decision: 'approve' | 'reject', alone = true): void {
  const rate = next.rateRequests.find((one) => one.id === requestId);
  if (rate) {
    if (alone && next.requests.some((one) => one.batchId === rate.batchId)) stop('invalid_decision', RATE_HAS_PRICES);
    if (decision === 'reject') next.rateRequests = next.rateRequests.filter((one) => one !== rate);
    else if (!applyRateRequest(next, rate)) stop('stale');
    return;
  }
  const offerRequest = next.offerRequests.find((one) => one.id === requestId);
  if (offerRequest) return decideOfferRequest(next, offerRequest, decision);
  const request = next.requests.find((one) => one.id === requestId) ?? stop('not_found');
  if (decision === 'reject') {
    next.requests = next.requests.filter((one) => one !== request);
    return;
  }
  if (alone && request.batchId && next.rateRequests.some((one) => one.batchId === request.batchId)) stop('invalid_decision', DECIDE_TOGETHER);
  const now = requestState(next, request) ?? stop('not_found');
  if (now.target.product.state === 'archived') stop('archived');
  if (now.stale || !now.price) stop('stale', STALE_PRICE_MESSAGE);
  applyPrice(next, now.target, now.price);
}

export function decideRequest(
  state: PracticeProducts,
  tryAs: TryAs,
  { requestId, decision }: { requestId: string; decision: 'approve' | 'reject' },
): Outcome {
  return change(state, tryAs, 'pricing.approve', (next) => {
    if (decision !== 'approve' && decision !== 'reject') stop('invalid_decision');
    decideOne(next, requestId, decision);
  });
}

/** What a request is called when it is skipped: the product and size or piece, with "(offer)" for an offer. */
export function requestName(state: PracticeProducts, requestId: string): string {
  const rate = state.rateRequests.find((one) => one.id === requestId);
  if (rate) return state.silver.find((one) => one.id === rate.silverCategoryId)?.name ?? 'A request that no longer exists';
  const price = state.requests.find((one) => one.id === requestId);
  const priced = price ? findTarget(state, { type: price.type, id: price.targetId }) : null;
  if (priced) return `${priced.product.name}, ${targetLabel(state, priced)}`;
  const offer = state.offerRequests.find((one) => one.id === requestId);
  const offered = offer ? findOfferTarget(state, offer.type, offer.targetId) : null;
  if (offered) {
    const label = offered.type === 'product' ? 'Whole product' : targetLabel(state, { product: offered.product, size: offered.size!, piece: offered.piece });
    return `${offered.product.name}, ${label} (offer)`;
  }
  return 'A request that no longer exists';
}

/**
 * The Owner approves or rejects several requests (prices and offers) at once. Each is checked and
 * decided on its own: one that is unknown, already decided or out of date is skipped with its message,
 * and the rest go ahead. At most 200.
 */
export function decideRequests(
  state: PracticeProducts,
  tryAs: TryAs,
  { requestIds, decision }: { requestIds: string[]; decision: 'approve' | 'reject' },
): Outcome {
  if (!can(tryAs, 'pricing.approve')) return refused('forbidden');
  if (!Array.isArray(requestIds) || requestIds.length < 1 || requestIds.length > MAX_PUBLISH) return refused('invalid_details');
  if (decision !== 'approve' && decision !== 'reject') return refused('invalid_decision');
  const ids = [...new Set(requestIds.map(String))];
  return change(state, tryAs, 'pricing.approve', (next) => {
    const skipped: { id: string; name: string; message: string }[] = [];
    let done = 0;
    for (const id of ids) {
      const name = requestName(next, id);
      const trial = structuredClone(next);
      const result = attempt(() => decideOne(trial, id, decision));
      if (result.ok) {
        Object.assign(next, trial);
        done += 1;
      } else {
        skipped.push({ id, name, message: result.message });
      }
    }
    return { batch: { done, skipped } };
  });
}

const OWNER_ONLY = 'In practice, change the silver rate and charges while trying as the Owner.';

/** Creates (no `id`) or changes a practice silver category. No saved price changes. */
export function saveSilver(
  state: PracticeProducts,
  tryAs: TryAs,
  input: Omit<PracticeSilver, 'id'> & { id?: string | undefined },
): Outcome {
  if (changeMode(tryAs) !== 'apply') return { ok: false, message: OWNER_ONLY };
  return change(state, tryAs, 'pricing.edit', (next) => {
    const id = input.id ?? newId();
    // Checked and refused as the real service does, in the same order.
    const parsed = silverSchema.safeParse({
      id,
      name: input.name,
      ratePaisePerGram: input.ratePaisePerGram,
      purity: input.purity,
      purityVerified: input.purityVerified,
      finish: input.finish,
      lines: input.lines,
      active: input.active,
    });
    if (!parsed.success) {
      const refusal = refusalFor(parsed.error, {
        name: 'invalid_name',
        ratePaisePerGram: 'invalid_rate',
        purity: 'invalid_purity',
        purityVerified: 'invalid_purity',
        finish: 'invalid_finish',
        lines: 'invalid_lines',
        active: 'invalid_status',
      });
      stop(refusal.reason, refusal.message);
    }
    const silver: PracticeSilver = parsed.data;
    const problem = checkCalculable(silver.lines, silver.ratePaisePerGram);
    if (problem) stop(problem.reason, problem.message);
    const at = next.silver.findIndex((one) => one.id === id);
    if (input.id !== undefined && at < 0) stop('not_found');
    // Compared without what the save itself adds.
    const old = { ...(next.silver[at] ?? silver) };
    for (const added of ['version', 'updatedAt', 'rateAt'] as const) delete old[added];
    if (at >= 0 && canonical(old) === canonical(silver)) stop('nothing_changed');
    if (isNameTaken(next.silver, silver.name, id)) stop('duplicate_name');
    putSilver(next, at, silver);
    return { id };
  });
}

/** The practice rounding and GST. No saved price changes. Practice keeps no GST number. */
export function saveSettings(
  state: PracticeProducts,
  tryAs: TryAs,
  input: { rounding: RoundingRule; gst: GstSetting },
): Outcome {
  return change(state, tryAs, 'settings.edit', (next) => {
    const rounding = roundingSchema.safeParse(input.rounding);
    if (!rounding.success) stop('invalid_rounding');
    const gst = gstSchema.safeParse(input.gst);
    if (!gst.success) stop(gst.error.issues[0]?.path[0] === 'rateBasisPoints' ? 'invalid_gst_rate' : 'invalid_gst');
    if (canonical({ rounding: next.rounding, gst: next.gst }) === canonical({ rounding: rounding.data, gst: gst.data })) {
      stop('nothing_changed');
    }
    next.rounding = rounding.data;
    next.gst = gst.data;
  });
}
