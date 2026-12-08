/** What to say about a typed list of weights, shared by the service, the form and its preview. */
import { parseWeights } from '@argiva/domain';
import { MAX_PIECES_AT_ONCE, MAX_WEIGHT_CENTIGRAMS } from './pricing-limits';

const SHOWN_ENTRY_LENGTH = 20;

/** A typed entry as a message may repeat it: nothing hidden or direction-changing, and short. */
function shown(entry: string): string {
  const characters = Array.from(entry.replace(/[\p{Cc}\p{Cf}]/gu, ''));
  if (!characters.length) return 'An entry with only hidden characters';
  const cut = characters.length > SHOWN_ENTRY_LENGTH;
  return `"${characters.slice(0, SHOWN_ENTRY_LENGTH).join('')}${cut ? '...' : ''}"`;
}

export function weightsProblem(refused: Extract<ReturnType<typeof parseWeights>, { ok: false }>): string {
  if (refused.tooMany) return `Add at most ${MAX_PIECES_AT_ONCE} weights at a time.`;
  return refused.tooHeavy
    ? `${shown(refused.entry)} is too heavy. A weight can be at most ${MAX_WEIGHT_CENTIGRAMS / 100} g.`
    : `${shown(refused.entry)} is not a weight. Enter grams above 0 with a dot and up to 2 decimals, one per line.`;
}

/** Enough for 100 weights with room to spare. */
const MAX_WEIGHTS_TEXT = 4_000;

/** The weights to add, one per piece, or why none can be. A piece without a weight is null. */
export function readNewPieces({
  weights,
  count,
}: {
  /** Weights in grams, as typed. Give either this or `count`. */
  weights?: string | undefined;
  count?: number | undefined;
}):
  | { ok: true; weights: (number | null)[] }
  | { ok: false; reason: 'invalid_pieces' | 'invalid_item_weight'; message?: string } {
  const wrong = { ok: false, reason: 'invalid_pieces' } as const;
  const wrongWeight = (message: string) => ({ ok: false, reason: 'invalid_item_weight', message }) as const;
  if ((weights === undefined) === (count === undefined)) return wrong;
  if (count !== undefined) {
    if (!Number.isInteger(count) || count < 1 || count > MAX_PIECES_AT_ONCE) return wrong;
    return { ok: true, weights: Array.from({ length: count }, () => null) };
  }
  if (typeof weights !== 'string') return wrong;
  if (weights.length > MAX_WEIGHTS_TEXT) {
    return wrongWeight('The list of weights is too long. Paste only the weights, one per line.');
  }
  const parsed = parseWeights(weights);
  if (!parsed.ok) return wrongWeight(weightsProblem(parsed));
  if (!parsed.centigrams.length) return wrongWeight('Enter at least one weight.');
  return { ok: true, weights: parsed.centigrams };
}
