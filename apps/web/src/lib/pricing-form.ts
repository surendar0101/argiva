/**
 * Turns what was typed in the pricing forms into the values the services take, or says which box is
 * wrong. Amounts and percentages are read exactly (see `rupees.ts`). The services check everything
 * again.
 */
import type { ChargeBasis, ChargeLine, PercentBase, RoundingRule } from '@argiva/pricing';
import {
  BASIS_LABELS,
  FINISH_LABELS,
  PERCENT_OF_LABELS,
  PURITY_LABELS,
  ROUNDING_MODE_LABELS,
  ROUNDING_STEPS,
} from './pricing-labels';
import {
  HAS_LETTER_OR_NUMBER,
  MAX_AMOUNT_PAISE,
  MAX_GST_BASIS_POINTS,
  MAX_GST_NUMBER_LENGTH,
  MAX_LINE_NAME_LENGTH,
  MAX_LINES,
  MAX_NAME_LENGTH,
  MAX_PERCENT_BASIS_POINTS,
  PLAIN_TEXT,
} from './pricing-limits';
import { formatPercent, formatRupees, parsePercent, parseRupees } from './rupees';
import { checkWhatsapp } from './whatsapp-check';
import type { CategoryDraft } from '../server/admin/categories';
import type { SettingsInput } from '../server/admin/settings';
import type { WhatsappInput } from '../server/shop-settings';
import type { TemplateDraft } from '../server/admin/templates';

/** `field` is the name of the box; `reload` means the screen is out of step and should be reloaded. */
export type FormProblem = { ok: false; message: string; field?: string; reload?: boolean };
export type Read<T> = { ok: true; input: T } | FormProblem;
/** Which item is being changed, and the version the person was looking at. Absent for a new one. */
export type Target = { id?: string; expectedVersion?: number };

class Problem extends Error {
  constructor(readonly problem: FormProblem) {
    super(problem.message);
  }
}

export function stop(message: string, field?: string, reload?: boolean): never {
  throw new Problem({ ok: false, message, ...(field ? { field } : {}), ...(reload ? { reload } : {}) });
}

export function reading<T>(work: () => T): Read<T> {
  try {
    return { ok: true, input: work() };
  } catch (error) {
    if (error instanceof Problem) return error.problem;
    throw error;
  }
}

export const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};
export const ticked = (data: FormData, name: string) => text(data, name) === 'yes';

export function readName(data: FormData, field: string, max: number, prefix = ''): string {
  const name = text(data, field).normalize('NFC').trim();
  const say = (sentence: string) => stop(prefix ? `${prefix}${sentence}` : sentence[0]!.toUpperCase() + sentence.slice(1), field);
  if (!name) say('enter a name.');
  if (name.length > max) say(`keep the name to ${max} characters.`);
  if (!PLAIN_TEXT.test(name)) say('use ordinary text in the name, on one line.');
  if (!HAS_LETTER_OR_NUMBER.test(name)) say('the name needs at least one letter or number.');
  return name;
}

export function choice<K extends string>(data: FormData, field: string, labels: Record<K, string>, message: string): K {
  const value = text(data, field);
  if (!Object.hasOwn(labels, value)) stop(message, field);
  return value as K;
}

function readLine(data: FormData, id: string, number: number): ChargeLine {
  const field = (part: string) => `line-${id}-${part}`;
  const prefix = `Charge ${number}: `;
  const name = readName(data, field('name'), MAX_LINE_NAME_LENGTH, prefix);
  const basis = choice<ChargeBasis>(data, field('basis'), BASIS_LABELS, `${prefix}choose how it is worked out.`);
  const percent = basis === 'percent';
  const typed = text(data, field('value'));
  const parsed = percent ? parsePercent(typed) : parseRupees(typed);
  if (!parsed.ok) stop(`${prefix}${parsed.message}`, field('value'));
  const value = 'paise' in parsed ? parsed.paise : parsed.basisPoints;
  if (percent && value > MAX_PERCENT_BASIS_POINTS) {
    stop(`${prefix}enter a percentage of ${formatPercent(MAX_PERCENT_BASIS_POINTS)} or less.`, field('value'));
  }
  if (!percent && value > MAX_AMOUNT_PAISE) {
    stop(`${prefix}enter an amount of at most ${formatRupees(MAX_AMOUNT_PAISE)}.`, field('value'));
  }
  const customerVisible = ticked(data, field('visible'));
  if (!percent) return { id, name, basis, value, customerVisible };
  const percentOf = choice<PercentBase>(data, field('percentOf'), PERCENT_OF_LABELS, `${prefix}choose what it is a percentage of.`);
  return { id, name, basis, value, percentOf, customerVisible };
}

export function readLines(data: FormData): ChargeLine[] {
  const ids = data.getAll('lineId').filter((id) => typeof id === 'string');
  if (ids.length > MAX_LINES) stop(`Use at most ${MAX_LINES} charges.`);
  return ids.map((id, index) => readLine(data, id, index + 1));
}

export function readVersion(data: FormData): number {
  const typed = text(data, 'expectedVersion');
  if (!/^\d{1,10}$/.test(typed)) stop('Some details are missing. Reload the page and try again.', undefined, true);
  return Number(typed);
}

export function readTarget(data: FormData): Target {
  const id = text(data, 'id');
  return id ? { id, expectedVersion: readVersion(data) } : {};
}

/** The charges alone, as the line editor names them. */
export const readChargesForm = (data: FormData): Read<ChargeLine[]> => reading(() => readLines(data));

/** A category or item name, by the same rules as the saved ones. */
export const readNameField = (data: FormData, field: string): Read<string> => reading(() => readName(data, field, MAX_NAME_LENGTH));

export function readCategoryForm(data: FormData): Read<CategoryDraft & Target> {
  return reading(() => {
    const name = readName(data, 'name', MAX_NAME_LENGTH);
    const rate = parseRupees(text(data, 'rate'));
    if (!rate.ok) stop(rate.message, 'rate');
    if (rate.paise === 0) stop('Enter a rate of more than zero.', 'rate');
    if (rate.paise > MAX_AMOUNT_PAISE) stop(`Enter a rate of at most ${formatRupees(MAX_AMOUNT_PAISE)} per gram.`, 'rate');
    const purity = choice(data, 'purity', PURITY_LABELS, 'Choose a purity.');
    const finish = choice(data, 'finish', FINISH_LABELS, 'Choose a finish.');
    return {
      ...readTarget(data),
      name,
      ratePaisePerGram: rate.paise,
      purity,
      purityVerified: ticked(data, 'purityVerified'),
      finish,
      lines: readLines(data),
      active: ticked(data, 'active'),
    };
  });
}

export function readTemplateForm(data: FormData): Read<TemplateDraft & Target> {
  return reading(() => {
    const name = readName(data, 'name', MAX_NAME_LENGTH);
    return { ...readTarget(data), name, lines: readLines(data), active: ticked(data, 'active') };
  });
}

export function readSettingsForm(data: FormData): Read<SettingsInput> {
  return reading(() => {
    const step = ROUNDING_STEPS.find((paise) => String(paise) === text(data, 'step'));
    if (step === undefined) stop('Choose a rounding step.', 'step');
    const mode = choice<RoundingRule['mode']>(data, 'mode', ROUNDING_MODE_LABELS, 'Choose how to round.');
    const enabled = ticked(data, 'gstEnabled');
    const rate = parsePercent(text(data, 'gstRate'));
    if (!rate.ok) stop(rate.message, 'gstRate');
    if (rate.basisPoints > MAX_GST_BASIS_POINTS) stop(`Enter a GST rate of ${formatPercent(MAX_GST_BASIS_POINTS)} or less.`, 'gstRate');
    const gstNumber = text(data, 'gstNumber').trim();
    if (gstNumber.length > MAX_GST_NUMBER_LENGTH || !PLAIN_TEXT.test(gstNumber)) {
      stop(`Enter a GST number of up to ${MAX_GST_NUMBER_LENGTH} characters.`, 'gstNumber');
    }
    if (enabled && !gstNumber) stop('Enter your GST number before switching GST on.', 'gstNumber');
    return {
      rounding: { stepPaise: step, mode },
      gst: { enabled, rateBasisPoints: rate.basisPoints },
      gstNumber: gstNumber || null,
      expectedVersion: readVersion(data),
    };
  });
}

/** Ask on WhatsApp: Yes or No, and the number as typed (the service reads it again). */
export function readWhatsappForm(data: FormData): Read<WhatsappInput> {
  return reading(() => {
    const answer = text(data, 'whatsappEnabled');
    if (answer !== 'yes' && answer !== 'no') stop('Choose Yes or No.', 'whatsappEnabled');
    const enabled = answer === 'yes';
    const number = text(data, 'whatsappNumber');
    const checked = checkWhatsapp(enabled, number);
    if (!checked.ok) stop(checked.message, 'whatsappNumber');
    return { enabled, number, expectedVersion: readVersion(data) };
  });
}
