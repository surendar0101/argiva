/** Rules for changing many prices at once: how one price moves, and which saved prices are out of date. */
import { calculatePrice, roundPaise, type PriceInput, type PriceResult, type RoundingRule } from '@argiva/pricing';
import { MAX_AMOUNT_PAISE, priceBasisKey, type SavedPrice } from './products';

/** A change to a price before GST: an amount of paise or a percentage in basis points, either sign. */
export type PriceAdjustment = { kind: 'amount'; paise: number } | { kind: 'percent'; basisPoints: number };

const BASIS_POINTS_PER_WHOLE = 10_000n;

/**
 * The price before GST after the change, or null when it is not a whole number of paise from 1 to
 * the largest price. A percentage is worked out to a paisa, halves up, then rounded by the rule; an
 * amount is added as it is.
 */
export function adjustPrice(beforeGstPaise: number, adjustment: PriceAdjustment, rounding: RoundingRule): number | null {
  if (!Number.isSafeInteger(beforeGstPaise)) return null;
  const change = adjustment.kind === 'amount' ? adjustment.paise : adjustment.basisPoints;
  if (!Number.isSafeInteger(change)) return null;
  const before = BigInt(beforeGstPaise);
  let result: bigint;
  if (adjustment.kind === 'amount') {
    result = before + BigInt(change);
  } else {
    const factor = BASIS_POINTS_PER_WHOLE + BigInt(change);
    if (factor < 0n || before < 0n) return null;
    result = (2n * before * factor + BASIS_POINTS_PER_WHOLE) / (2n * BASIS_POINTS_PER_WHOLE);
  }
  if (result < 1n || result > BigInt(MAX_AMOUNT_PAISE)) return null;
  const paise = adjustment.kind === 'amount' ? Number(result) : roundPaise(Number(result), rounding);
  return paise >= 1 && paise <= MAX_AMOUNT_PAISE ? paise : null;
}

export type PriceReview =
  | { listed: false }
  | {
      listed: true;
      handSet: boolean;
      /** The price from today's settings (the typed price, for piece rate). */
      calculated: PriceResult;
      /** A hand-set price worked out with today's settings; null otherwise. */
      kept: PriceResult | null;
      /** Ticked by default: only a calculated price that can be worked out. */
      selected: boolean;
    };

/**
 * Whether a saved price is out of date. A calculated price is when today's price differs from the
 * saved one, or its GST setting differs; a hand-set price when what it was worked out from changed,
 * or every one would be listed for ever. `inputNow` has no typed price for a calculator item, and the saved price before
 * GST as the typed price for piece rate.
 */
export function reviewPrice(saved: SavedPrice, inputNow: PriceInput): PriceReview {
  const calculated = calculatePrice(inputNow);
  const handSet = saved.handSet;
  // A price whose GST part changed is out of date even when rounding leaves the final price as it was:
  // what the price says about GST (and what stage 4 reads) is no longer true.
  const sameGst =
    saved.input.gst.enabled === inputNow.gst.enabled && (!inputNow.gst.enabled || saved.input.gst.rateBasisPoints === inputNow.gst.rateBasisPoints);
  if (handSet ? priceBasisKey(saved.input) === priceBasisKey(inputNow) : sameGst && calculated.ok && calculated.finalPaise === saved.finalPaise) {
    return { listed: false };
  }
  const kept = handSet ? calculatePrice({ ...inputNow, typedPricePaise: saved.beforeGstPaise }) : null;
  return { listed: true, handSet, calculated, kept, selected: !handSet && calculated.ok };
}
