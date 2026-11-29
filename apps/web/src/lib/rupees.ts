/**
 * Reading and writing rupee amounts, percentages and weights as people type them, using whole
 * numbers only.
 * Money is whole paise; percentages are basis points (hundredths of a percent); weights are
 * hundredths of a gram.
 *
 * The rule: typed text is either read exactly or refused with a message. Nothing is rounded,
 * cut short or guessed.
 * - Spaces and line breaks around the number are ignored. Nothing else around it is.
 * - Digits 0 to 9 only (no other digit scripts, no full-width digits, no `1e3`).
 * - No signs, symbols or units (`+`, `-`, `₹`, `%`) and no spaces inside.
 * - Commas are optional, but only in correct groups: `1,200`, `1,00,000` or `100,000`. So `12,5`
 *   (a comma meant as a point) is refused, not read as 125.
 * - At most one point, with digits on both sides, and one or two digits after it: `0.5`, not `.5`
 *   or `1.`.
 * - No extra zero at the start: `0.5` is fine, `007` is refused.
 * - The result must be held exactly (at most `Number.MAX_SAFE_INTEGER` paise or basis points).
 */

type Parsed = { ok: true; hundredths: number } | { ok: false; message: string };

/** Plain digits, Indian groups (1,00,000) or groups of three (100,000). */
const WHOLE = String.raw`(?:0|[1-9]\d*|[1-9]\d?(?:,\d{2})*,\d{3}|[1-9]\d{0,2}(?:,\d{3})+)`;
const AMOUNT = new RegExp(String.raw`^(${WHOLE})(?:\.(\d{1,2}))?$`);
const TOO_PRECISE = new RegExp(String.raw`^${WHOLE}\.\d{3,}$`);
const NEGATIVE = /^[-−]\s*[\d.]/;

interface Wording {
  blank: string;
  negative: string;
  tooPrecise: string;
  unreadable: string;
  tooLarge: string;
}

function parseHundredths(text: string, wording: Wording): Parsed {
  const typed = text.trim();
  const refuse = (message: string): Parsed => ({ ok: false, message });
  if (!typed) return refuse(wording.blank);
  if (NEGATIVE.test(typed)) return refuse(wording.negative);
  if (TOO_PRECISE.test(typed)) return refuse(wording.tooPrecise);
  const match = AMOUNT.exec(typed);
  if (!match) return refuse(wording.unreadable);
  const [, whole = '', fraction = ''] = match;
  const hundredths = BigInt(whole.replaceAll(',', '')) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (hundredths > BigInt(Number.MAX_SAFE_INTEGER)) return refuse(wording.tooLarge);
  return { ok: true, hundredths: Number(hundredths) };
}

const RUPEES: Wording = {
  blank: 'Enter an amount in rupees.',
  negative: 'The amount cannot be less than zero.',
  tooPrecise: 'Use at most 2 digits after the point (paise).',
  unreadable: 'Enter the amount in digits, for example 1200 or 1,200.50, with no symbols or spaces.',
  tooLarge: 'This amount is too large.',
};

const PERCENT: Wording = {
  blank: 'Enter a percentage.',
  negative: 'The percentage cannot be less than zero.',
  tooPrecise: 'Use at most 2 digits after the point.',
  unreadable: 'Enter the percentage in digits, for example 3 or 2.5, without the % sign.',
  tooLarge: 'This percentage is too large.',
};

const WEIGHT: Wording = {
  blank: 'Enter a weight in grams.',
  negative: 'The weight cannot be less than zero.',
  tooPrecise: 'Use at most 2 digits after the point.',
  unreadable: 'Enter the weight in digits, for example 24.1, without the g.',
  tooLarge: 'This weight is too large.',
};

/** Grams as typed, read exactly into hundredths of a gram. */
export function parseWeight(text: string): { ok: true; centigrams: number } | { ok: false; message: string } {
  const parsed = parseHundredths(text, WEIGHT);
  return parsed.ok ? { ok: true, centigrams: parsed.hundredths } : parsed;
}

export function parseRupees(text: string): { ok: true; paise: number } | { ok: false; message: string } {
  const parsed = parseHundredths(text, RUPEES);
  return parsed.ok ? { ok: true, paise: parsed.hundredths } : parsed;
}

export function parsePercent(text: string): { ok: true; basisPoints: number } | { ok: false; message: string } {
  const parsed = parseHundredths(text, PERCENT);
  return parsed.ok ? { ok: true, basisPoints: parsed.hundredths } : parsed;
}

/** Zero or more whole hundredths; anything else is shown as it is rather than guessed at. */
const isHundredths = (value: number) => Number.isSafeInteger(value) && value >= 0;
const parts = (value: number) => {
  const amount = BigInt(value);
  return { whole: amount / 100n, fraction: String(amount % 100n).padStart(2, '0') };
};

/** Paise as the text to put in a box: `1200.50`, or `1200` when there are no paise. */
export function rupeesText(paise: number): string {
  if (!isHundredths(paise)) return String(paise);
  const { whole, fraction } = parts(paise);
  return fraction === '00' ? `${whole}` : `${whole}.${fraction}`;
}

/** Paise as shown to people, with the rupee sign and Indian grouping. */
export function formatRupees(paise: number): string {
  if (!isHundredths(paise)) return String(paise);
  const { whole, fraction } = parts(paise);
  return `₹${whole.toLocaleString('en-IN')}${fraction === '00' ? '' : `.${fraction}`}`;
}

/** Basis points as the text to put in a box: `2.5`. */
export function percentText(basisPoints: number): string {
  if (!isHundredths(basisPoints)) return String(basisPoints);
  const { whole, fraction } = parts(basisPoints);
  const digits = fraction.replace(/0+$/, '');
  return digits ? `${whole}.${digits}` : `${whole}`;
}

/** Hundredths of a gram as the text to put in a box: `24.1`. */
export const weightText = (centigrams: number): string => percentText(centigrams);

export const formatPercent = (basisPoints: number): string =>
  isHundredths(basisPoints) ? `${percentText(basisPoints)}%` : String(basisPoints);
