import type { RoundingRule } from './types';

/** Rounds a price to the rule's step. A positive amount never becomes zero. */
export function roundPaise(paise: number, rule: RoundingRule): number {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new RangeError('The amount must be a whole number of paise, zero or more.');
  }
  const amount = BigInt(paise);
  const step = BigInt(rule.stepPaise);
  let steps = rule.mode === 'up' ? (amount + step - 1n) / step : (2n * amount + step) / (2n * step);
  if (steps === 0n && amount > 0n) steps = 1n;
  const rounded = Number(steps * step);
  if (!Number.isSafeInteger(rounded)) {
    throw new RangeError('The rounded amount is too large to hold exactly.');
  }
  return rounded;
}
