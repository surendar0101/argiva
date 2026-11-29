/** Reads the playground's boxes with the same rules as the real pricing forms. Nothing is rounded. */
import type { GstSetting, RoundingRule } from '@argiva/pricing';
import { ROUNDING_MODE_LABELS, ROUNDING_STEPS } from '../../../lib/pricing-labels';
import { readNameField, type Read } from '../../../lib/pricing-form';
import { MAX_AMOUNT_PAISE, MAX_GST_BASIS_POINTS } from '../../../lib/pricing-limits';
import { formatPercent, formatRupees, parsePercent, parseRupees, parseWeight, weightText } from '../../../lib/rupees';
import { MAX_WEIGHT_CENTIGRAMS } from './practice-store';

const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};
const wrong = (message: string, field: string) => ({ ok: false as const, message, field });

/** An optional amount of money above zero; an empty box means none. */
function money(data: FormData, field: string, zero: string, most: string): Read<number | undefined> {
  const typed = text(data, field);
  if (!typed.trim()) return { ok: true, input: undefined };
  const parsed = parseRupees(typed);
  if (!parsed.ok) return wrong(parsed.message, field);
  if (parsed.paise === 0) return wrong(zero, field);
  if (parsed.paise > MAX_AMOUNT_PAISE) return wrong(most, field);
  return { ok: true, input: parsed.paise };
}

export function readSettings(data: FormData): Read<{ rounding: RoundingRule; gst: GstSetting }> {
  const step = ROUNDING_STEPS.find((paise) => String(paise) === text(data, 'step'));
  if (step === undefined) return wrong('Choose a rounding step.', 'step');
  const mode = text(data, 'mode');
  if (!Object.hasOwn(ROUNDING_MODE_LABELS, mode)) return wrong('Choose how to round.', 'mode');
  const rate = parsePercent(text(data, 'gstRate'));
  if (!rate.ok) return wrong(rate.message, 'gstRate');
  if (rate.basisPoints > MAX_GST_BASIS_POINTS) {
    return wrong(`Enter a GST rate of ${formatPercent(MAX_GST_BASIS_POINTS)} or less.`, 'gstRate');
  }
  return {
    ok: true,
    input: {
      rounding: { stepPaise: step, mode: mode as RoundingRule['mode'] },
      gst: { enabled: text(data, 'gstEnabled') === 'yes', rateBasisPoints: rate.basisPoints },
    },
  };
}

export function readPracticeCategory(data: FormData): Read<{ name: string; ratePaisePerGram: number | undefined }> {
  const name = readNameField(data, 'name');
  if (!name.ok) return name;
  const rate = money(
    data,
    'rate',
    'Enter a rate of more than zero, or leave it empty.',
    `Enter a rate of at most ${formatRupees(MAX_AMOUNT_PAISE)} per gram.`,
  );
  if (!rate.ok) return rate;
  return { ok: true, input: { name: name.input, ratePaisePerGram: rate.input } };
}

export interface ItemBoxes {
  name: string;
  typedPricePaise: number | undefined;
  /** Calculator items only. */
  categoryId?: string;
  weightCentigrams?: number | undefined;
}

export function readPracticeItem(data: FormData, calculator: boolean): Read<ItemBoxes> {
  const name = readNameField(data, 'name');
  if (!name.ok) return name;
  const price = money(
    data,
    'price',
    'Enter a price of more than zero, or leave it empty.',
    `Enter a price of at most ${formatRupees(MAX_AMOUNT_PAISE)}.`,
  );
  if (!price.ok) return price;
  const boxes = { name: name.input, typedPricePaise: price.input };
  if (!calculator) return { ok: true, input: boxes };
  let weightCentigrams: number | undefined;
  const typed = text(data, 'weight');
  if (typed.trim()) {
    const weight = parseWeight(typed);
    if (!weight.ok) return wrong(weight.message, 'weight');
    if (weight.centigrams === 0) return wrong('Enter a weight of more than zero, or leave it empty.', 'weight');
    if (weight.centigrams > MAX_WEIGHT_CENTIGRAMS) {
      return wrong(`Enter a weight of at most ${weightText(MAX_WEIGHT_CENTIGRAMS)} g.`, 'weight');
    }
    weightCentigrams = weight.centigrams;
  }
  return { ok: true, input: { ...boxes, categoryId: text(data, 'category'), weightCentigrams } };
}
