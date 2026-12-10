import { roundPaise } from './rounding';
import type {
  CalculatorInput, ChargeLine, PriceInput, PricedLine, PriceResult, RoundingRule,
} from './types';

const CENTIGRAMS_PER_GRAM = 100n;
const BASIS_POINTS_PER_WHOLE = 10_000n;
const ROUNDING_STEPS: readonly number[] = [100, 1000, 5000];
const AFTER_GST_ROUNDING: RoundingRule = { stepPaise: 100, mode: 'nearest' };
const TOO_LARGE = 'The price is too large to work out exactly.';

type FailureReason = Extract<PriceResult, { ok: false }>['reason'];

/** Why no price can be given. Thrown inside this file and returned as a result. */
class PriceProblem extends Error {
  constructor(readonly reason: FailureReason, detail: string) {
    super(detail);
  }
}

function ensure(condition: boolean, detail: string): asserts condition {
  if (!condition) throw new PriceProblem('invalid_input', detail);
}

const isWholeAmount = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

function toSafeNumber(amount: bigint): number {
  ensure(amount <= BigInt(Number.MAX_SAFE_INTEGER), TOO_LARGE);
  return Number(amount);
}

/** The amounts passed in are already checked, so rounding can only fail by growing too large. */
function roundAmount(paise: number, rule: RoundingRule): number {
  try {
    return roundPaise(paise, rule);
  } catch (error) {
    if (error instanceof RangeError) throw new PriceProblem('invalid_input', TOO_LARGE);
    throw error;
  }
}

function checkCommonInput({ method, rounding, gst, typedPricePaise }: PriceInput): void {
  ensure(method === 'calculator' || method === 'piece_rate', 'The pricing method is not known.');
  ensure(ROUNDING_STEPS.includes(rounding.stepPaise), 'The rounding step is not one of the choices.');
  ensure(rounding.mode === 'nearest' || rounding.mode === 'up', 'The rounding direction is not known.');
  ensure(
    isWholeAmount(gst.rateBasisPoints),
    'The GST rate must be a whole number of basis points, zero or more.',
  );
  ensure(
    typedPricePaise === undefined || isWholeAmount(typedPricePaise),
    'The typed price must be a whole number of paise, zero or more.',
  );
}

function checkLine({ name, basis, value, percentOf }: ChargeLine): void {
  ensure(
    basis === 'fixed' || basis === 'per_gram' || basis === 'percent',
    `The charge "${name}" has an unknown type.`,
  );
  ensure(isWholeAmount(value), `The charge "${name}" must be a whole number, zero or more.`);
  ensure(
    basis !== 'percent' || percentOf === 'silver_value' || percentOf === 'running_total',
    `The charge "${name}" needs to say what it is a percentage of.`,
  );
}

/** The category's charge lines with this item's changes applied, in order. */
function resolveLines({ lines, overrides = [] }: CalculatorInput): ChargeLine[] {
  const resolved: ChargeLine[] = [];
  const indexOf = (id: string) => resolved.findIndex((line) => line.id === id);
  const add = (line: ChargeLine) => {
    checkLine(line);
    ensure(indexOf(line.id) === -1, `Two charges share the id "${line.id}".`);
    resolved.push(line);
  };
  lines.forEach(add);
  for (const override of overrides) {
    if (override.kind === 'add') {
      add(override.line);
      continue;
    }
    ensure(override.kind === 'change' || override.kind === 'remove', 'A charge change is not known.');
    const index = indexOf(override.id);
    const line = resolved[index];
    ensure(line !== undefined, `There is no charge with the id "${override.id}" to ${override.kind}.`);
    if (override.kind === 'remove') {
      resolved.splice(index, 1);
    } else {
      const changed = { ...line, value: override.value };
      checkLine(changed);
      resolved[index] = changed;
    }
  }
  return resolved;
}

/** Divides two non-negative whole numbers, rounding halves up. */
const divideHalfUp = (amount: bigint, divisor: bigint): bigint =>
  (2n * amount + divisor) / (2n * divisor);

/** Writes a number of hundredths as a decimal, without trailing zeros. */
function formatHundredths(hundredths: number): string {
  const value = BigInt(hundredths);
  const fraction = String(value % 100n).padStart(2, '0').replace(/0+$/, '');
  return fraction ? `${value / 100n}.${fraction}` : `${value / 100n}`;
}

function formatRupees(paise: bigint): string {
  const rupees = (paise / 100n).toLocaleString('en-IN');
  const rest = paise % 100n;
  return rest ? `₹${rupees}.${String(rest).padStart(2, '0')}` : `₹${rupees}`;
}

interface LineContext {
  weightCentigrams: number;
  silverValue: bigint;
  runningTotal: bigint;
}

function priceLine(line: ChargeLine, context: LineContext): { amount: bigint; explanation: string } {
  const value = BigInt(line.value);
  switch (line.basis) {
    case 'fixed':
      return { amount: value, explanation: `Fixed charge of ${formatRupees(value)}` };
    case 'per_gram':
      return {
        amount: divideHalfUp(BigInt(context.weightCentigrams) * value, CENTIGRAMS_PER_GRAM),
        explanation: `${formatHundredths(context.weightCentigrams)} g × ${formatRupees(value)} per gram`,
      };
    case 'percent': {
      const onSilver = line.percentOf === 'silver_value';
      const base = onSilver ? context.silverValue : context.runningTotal;
      const label = onSilver ? 'the silver value' : 'the silver value and the lines above';
      return {
        amount: divideHalfUp(base * value, BASIS_POINTS_PER_WHOLE),
        // One basis point is a hundredth of a percent.
        explanation: `${formatHundredths(line.value)}% of ${label} (${formatRupees(base)})`,
      };
    }
  }
}

function suggestPrice(input: CalculatorInput) {
  const { weightCentigrams, ratePaisePerGram, typedPricePaise, rounding } = input;
  ensure(
    weightCentigrams === undefined || isWholeAmount(weightCentigrams),
    'The weight must be a whole number of hundredths of a gram, zero or more.',
  );
  ensure(
    ratePaisePerGram === undefined || isWholeAmount(ratePaisePerGram),
    'The silver rate must be a whole number of paise per gram, zero or more.',
  );
  ensure(typedPricePaise !== 0, 'A typed price must be more than zero.');
  const chargeLines = resolveLines(input);
  if (!weightCentigrams) {
    throw new PriceProblem('missing_weight', 'Add the weight to get a price.');
  }
  if (!ratePaisePerGram) {
    throw new PriceProblem('missing_rate', 'Add the silver rate to get a price.');
  }

  const silverValue = divideHalfUp(
    BigInt(weightCentigrams) * BigInt(ratePaisePerGram),
    CENTIGRAMS_PER_GRAM,
  );
  let runningTotal = silverValue;
  const lines: PricedLine[] = chargeLines.map((line) => {
    const { amount, explanation } = priceLine(line, { weightCentigrams, silverValue, runningTotal });
    runningTotal += amount;
    const { id, name, customerVisible } = line;
    return { id, name, amountPaise: toSafeNumber(amount), explanation, customerVisible };
  });
  const subtotalPaise = toSafeNumber(runningTotal);
  return {
    lines,
    silverValuePaise: toSafeNumber(silverValue),
    subtotalPaise,
    suggestedPaise: roundAmount(subtotalPaise, rounding),
  };
}

function buildPrice(input: PriceInput): PriceResult {
  checkCommonInput(input);
  const suggestion = input.method === 'calculator'
    ? suggestPrice(input)
    : { lines: [], silverValuePaise: null, subtotalPaise: null, suggestedPaise: null };
  const { suggestedPaise } = suggestion;
  const chosenPaise = input.typedPricePaise ?? suggestedPaise;
  if (chosenPaise === null || (input.method === 'piece_rate' && chosenPaise === 0)) {
    throw new PriceProblem('missing_price', 'Type a price for this item.');
  }
  ensure(chosenPaise > 0, 'The price comes to nothing. Check the weight, rate and charges.');

  const { enabled, rateBasisPoints } = input.gst;
  const gstPaise = enabled
    ? toSafeNumber(divideHalfUp(BigInt(chosenPaise) * BigInt(rateBasisPoints), BASIS_POINTS_PER_WHOLE))
    : 0;
  // Without GST the customer pays exactly the chosen price. With GST the total is rounded to the
  // nearest whole rupee, whatever the rounding rule, which only shapes suggested prices.
  const finalPaise = enabled
    ? roundAmount(toSafeNumber(BigInt(chosenPaise) + BigInt(gstPaise)), AFTER_GST_ROUNDING)
    : chosenPaise;
  return {
    ok: true,
    ...suggestion,
    chosenPaise,
    handSet: suggestedPaise !== null && chosenPaise !== suggestedPaise,
    gstPaise,
    roundOffPaise: finalPaise - chosenPaise - gstPaise,
    finalPaise,
  };
}

/** Works out a price from the given inputs, or says why no price can be given. */
export function calculatePrice(input: PriceInput): PriceResult {
  try {
    return buildPrice(input);
  } catch (error) {
    if (error instanceof PriceProblem) {
      return { ok: false, reason: error.reason, detail: error.message };
    }
    throw error;
  }
}
