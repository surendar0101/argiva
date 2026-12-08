import type { PieceState } from '@argiva/domain';
import { calculatePrice, type ChargeLine, type ChargeOverride, type PriceResult } from '@argiva/pricing';
import { MAX_LINES, MAX_PERCENT_BASIS_POINTS, SAMPLE_RATE_PAISE_PER_GRAM } from './pricing-limits';
import { MISSING_PRODUCT_CHARGE, missingPieceChargeMessage, refuse, type PricingRefusal } from './refusal-messages';

/** The charges after these changes, applied in the order the pricing module applies them. */
export function applyOverrides(lines: ChargeLine[], overrides: ChargeOverride[]): ChargeLine[] {
  let result = lines;
  for (const item of overrides) {
    if (item.kind === 'add') result = [...result, item.line];
    else if (item.kind === 'remove') result = result.filter((line) => line.id !== item.id);
    else result = result.map((line) => (line.id === item.id ? { ...line, value: item.value } : line));
  }
  return result;
}

/** The ids of the charges a product ends up with: its silver category's, with its changes. */
export function chargeIds(lines: ChargeLine[], overrides: ChargeOverride[]): Set<string> {
  const ids = new Set(lines.map((line) => line.id));
  for (const item of overrides) {
    if (item.kind === 'add') ids.add(item.line.id);
    if (item.kind === 'remove') ids.delete(item.id);
  }
  return ids;
}

/** Whether a change or a leaving-out names a charge that is not among `ids`. */
const namesMissing = (ids: ReadonlySet<string>, overrides: readonly ChargeOverride[]): boolean =>
  overrides.some((item) => item.kind !== 'add' && !ids.has(item.id));

/** The pieces that can still be priced, and so have a charges form. */
const OPEN_PIECE_STATES: readonly PieceState[] = ['waiting_price', 'available'];

interface ChargesOf {
  /** The silver category's charges. */
  lines: ChargeLine[];
  /** The product's changes to them. */
  overrides: ChargeOverride[];
}

/**
 * The codes of the pieces whose own changes name a charge the product has `before` and would not have
 * `after`, shortest first. A sold or withdrawn piece has no charges form, so it blocks nothing; if it
 * is put back, `missingCharge` says what to do.
 */
export function orphanedPieces(
  before: ChargesOf,
  after: ChargesOf,
  pieces: readonly { code: string; state: PieceState; lineOverrides: ChargeOverride[] }[],
): string[] {
  const kept = chargeIds(after.lines, after.overrides);
  const lost = new Set([...chargeIds(before.lines, before.overrides)].filter((id) => !kept.has(id)));
  return pieces
    .filter(
      (piece) =>
        OPEN_PIECE_STATES.includes(piece.state) && piece.lineOverrides.some((item) => item.kind !== 'add' && lost.has(item.id)),
    )
    .map((piece) => piece.code)
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
}

/**
 * What to do when the product's or the piece's changes name a charge that is no longer there (one
 * removed from the silver category, say), or null. The product comes first: its charges are saved
 * before a piece's can be.
 */
export function missingCharge(
  lines: ChargeLine[],
  productOverrides: ChargeOverride[],
  piece: { code: string; lineOverrides: ChargeOverride[] } | null,
): string | null {
  if (namesMissing(new Set(lines.map((line) => line.id)), productOverrides)) return MISSING_PRODUCT_CHARGE;
  if (piece && namesMissing(chargeIds(lines, productOverrides), piece.lineOverrides)) return missingPieceChargeMessage(piece.code);
  return null;
}

/** The result in plain words: the pricing module's own sentence names a charge only by its id. */
export function explainPrice(result: PriceResult, missing: string | null): PriceResult {
  return result.ok || !missing ? result : { ...result, detail: missing };
}

/** Why these charge changes cannot be used, or null. Each change must name a charge there is. */
export function overridesProblem(lines: ChargeLine[], overrides: ChargeOverride[]): string | null {
  const all = [...lines, ...overrides.flatMap((item) => (item.kind === 'add' ? [item.line] : []))];
  const tooLarge = overrides.some(
    (item) =>
      item.kind === 'change' &&
      item.value > MAX_PERCENT_BASIS_POINTS &&
      all.some((line) => line.id === item.id && line.basis === 'percent'),
  );
  const result = calculatePrice({
    method: 'calculator',
    weightCentigrams: 10_000,
    ratePaisePerGram: SAMPLE_RATE_PAISE_PER_GRAM,
    lines,
    overrides,
    rounding: { stepPaise: 100, mode: 'nearest' },
    gst: { enabled: false, rateBasisPoints: 0 },
  });
  if (tooLarge || !result.ok) return 'Check the charge changes. A price cannot be worked out with them.';
  return chargeIds(lines, overrides).size > MAX_LINES ? `Use at most ${MAX_LINES} charges.` : null;
}

/** The weight (100 g) used to check that the charges can be worked out. */
const SAMPLE_WEIGHT_CENTIGRAMS = 10_000;

/** The pricing module must be able to work out a price with these charges. */
export function checkCalculable(lines: ChargeLine[], ratePaisePerGram: number): PricingRefusal | null {
  const result = calculatePrice({
    method: 'calculator',
    weightCentigrams: SAMPLE_WEIGHT_CENTIGRAMS,
    ratePaisePerGram,
    lines,
    rounding: { stepPaise: 100, mode: 'nearest' },
    gst: { enabled: false, rateBasisPoints: 0 },
  });
  if (result.ok) return null;
  // The pricing module's own sentences speak of its inputs (the weight and rate here are only
  // samples), so the person is told what it means for the charges.
  return refuse(
    'invalid_lines',
    result.detail.includes('too large')
      ? 'Check the charges. Together they make a price too large to work out exactly. Make some charges smaller.'
      : 'Check the charges. A price cannot be worked out with them.',
  );
}

/**
 * The product's charge changes to keep when its details are saved. They belong to one silver
 * category's charges, so another category starts without them. Someone who may not change charges
 * keeps the stored ones; the save is refused if the change would drop them.
 */
export function keptOverrides(
  mayCharge: boolean,
  current: { silverCategoryId: string | null; lineOverrides: ChargeOverride[] },
  draft: { method: string; silverCategoryId?: string | null | undefined },
): ChargeOverride[] {
  const keeps = !mayCharge || (draft.method === 'calculator' && current.silverCategoryId === draft.silverCategoryId);
  return keeps ? current.lineOverrides : [];
}
