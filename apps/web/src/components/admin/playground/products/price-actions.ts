/**
 * Practice prices: the Owner's applies at once, the Manager's waits for the Owner, and the Editor
 * cannot set one. Also the practice silver rate and settings, so that a waiting price can be seen to
 * go out of date and a saved price to stay as it is.
 */
import {
  canonical,
  changeMode,
  givesSizePriceToPieces,
  isSamePrice,
  priceProblem,
  stateAfterPricing,
  waitsForSizePrice,
  workOutPrice,
  type SavedPrice,
} from '@argiva/domain';
import { calculatePrice, type GstSetting, type PriceResult, type RoundingRule } from '@argiva/pricing';
import { checkCalculable, explainPrice } from '../../../../lib/product-charges';
import { typedPriceSchema } from '../../../../lib/product-schema';
import { refusalFor, STALE_PRICE_MESSAGE } from '../../../../lib/refusal-messages';
import type { SavePriceInput } from '../../../../server/admin/prices';
import { change, dropRequests, isNameTaken, look, newId, refused, stop, touch } from './change';
import { findTarget, inputFor, missingFor, requestState, type Target } from './pricing';
import { gstSchema, roundingSchema, silverSchema } from './stored';
import type { Outcome, PracticeProducts, PracticeSilver, TryAs } from './types';

/** Stops unless a price may be set on this size or piece. */
function priceable(state: PracticeProducts, wanted: SavePriceInput['target']): Target {
  const target = findTarget(state, wanted) ?? stop('not_found');
  const problem = priceProblem(target.type, target.product);
  if (problem) stop(problem);
  return target;
}

function applyPrice(state: PracticeProducts, { type, product, size, piece, own }: Target, price: SavedPrice): void {
  own.price = price;
  own.priceVersion += 1;
  if (piece) piece.state = stateAfterPricing(piece.state);
  else if (givesSizePriceToPieces(type, product)) {
    for (const waiting of product.pieces) {
      if (waiting.sizeId !== size.id || !waitsForSizePrice(waiting.state, waiting.price !== null)) continue;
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

/** Without `typedPricePaise` the suggestion is taken. */
export function savePrice(
  state: PracticeProducts,
  tryAs: TryAs,
  input: Omit<SavePriceInput, 'expectedVersion'>,
): Outcome {
  const typed = typedPriceSchema.safeParse(input.typedPricePaise);
  if (changeMode(tryAs) === 'none') return refused('forbidden');
  if (!typed.success) return refused('invalid_price');
  return change(state, tryAs, 'products.price', (next) => {
    const target = priceable(next, input.target);
    const worked = workOutPrice(inputFor(next, target, typed.data));
    if (!worked.ok) stop('no_price', missingFor(next, target) ?? worked.reason);
    const { price, basisKey } = worked;
    const { own } = target;
    const mode = changeMode(tryAs);
    if (own.price && isSamePrice(own.price, price, basisKey)) {
      // The Manager sending the price in use takes back the request waiting for it.
      if (mode !== 'request' || !next.requests.some((request) => request.targetId === own.id)) stop('nothing_changed');
      dropRequests(next, [own.id]);
      return { status: 'withdrawn' };
    }
    if (mode === 'apply') {
      applyPrice(next, target, price);
      return { status: 'applied' };
    }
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
    });
    return { status: 'requested' };
  });
}

export function decideRequest(
  state: PracticeProducts,
  tryAs: TryAs,
  { requestId, decision }: { requestId: string; decision: 'approve' | 'reject' },
): Outcome {
  return change(state, tryAs, 'pricing.approve', (next) => {
    if (decision !== 'approve' && decision !== 'reject') stop('invalid_decision');
    const request = next.requests.find((one) => one.id === requestId) ?? stop('not_found');
    if (decision === 'reject') {
      next.requests = next.requests.filter((one) => one !== request);
      return;
    }
    const now = requestState(next, request) ?? stop('not_found');
    if (now.target.product.state === 'archived') stop('archived');
    if (now.stale || !now.price) stop('stale', STALE_PRICE_MESSAGE);
    applyPrice(next, now.target, now.price);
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
    if (at >= 0 && canonical(next.silver[at]) === canonical(silver)) stop('nothing_changed');
    if (isNameTaken(next.silver, silver.name, id)) stop('duplicate_name');
    if (at < 0) next.silver.push(silver);
    else next.silver[at] = silver;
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
