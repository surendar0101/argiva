/**
 * The practice data of the playground: its samples, what can be done with it, and keeping it on
 * this device. Nothing here talks to the server. Stored data is checked completely before it is
 * used; if it cannot be read the samples are shown and the person is told.
 */
import {
  comparePrices,
  type CalculatorInput,
  type ChargeLine,
  type GstSetting,
  type PieceRateInput,
  type PriceInput,
  type RoundingRule,
} from '@argiva/pricing';
import { z } from 'zod';
import {
  HAS_LETTER_OR_NUMBER,
  MAX_AMOUNT_PAISE,
  MAX_GST_BASIS_POINTS,
  MAX_LINE_NAME_LENGTH,
  MAX_LINES,
  MAX_NAME_LENGTH,
  MAX_PERCENT_BASIS_POINTS,
  PLAIN_TEXT,
} from '../../../lib/pricing-limits';
import type { CategoryRef, ChangeInputs, ExplainedRow } from './explain-change';

export { explainChange } from './explain-change';

export const PRACTICE_KEY = 'argiva.practice.v1';
const triedKey = (userId: string) => `argiva.practice.tried.${userId}`;
const triedProductsKey = (userId: string) => `argiva.practice.products.tried.${userId}`;

export const MAX_PRACTICE_CATEGORIES = 20;
const MAX_PRACTICE_ITEMS = 10;
/** Far more than the largest allowed practice data; anything longer was not written by us. */
const MAX_STORED_LENGTH = 400_000;
/** Weights share the upper limit of amounts. */
export const MAX_WEIGHT_CENTIGRAMS = MAX_AMOUNT_PAISE;

const UNREADABLE = 'The practice saved on this device could not be read, so the samples are shown.';
const NO_STORAGE =
  'This browser is not letting the page keep practice on this device. You can still practise, but changes are lost when you leave.';
const NOT_KEPT = 'This change could not be kept on this device. It will be lost when you leave the page.';
const NOT_REMOVED = 'The samples are shown, but the old practice could not be removed from this device and may come back.';

const text = (max: number) => z.string().min(1).max(max).regex(PLAIN_TEXT).regex(HAS_LETTER_OR_NUMBER);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const amount = z.number().int().min(0).max(MAX_AMOUNT_PAISE);
const positive = amount.min(1);

const line = z
  .strictObject({
    id,
    name: text(MAX_LINE_NAME_LENGTH),
    basis: z.enum(['fixed', 'per_gram', 'percent']),
    value: amount,
    percentOf: z.enum(['silver_value', 'running_total']).optional(),
    customerVisible: z.boolean(),
  })
  .refine((one) => one.basis !== 'percent' || (one.percentOf !== undefined && one.value <= MAX_PERCENT_BASIS_POINTS));

const unique = (list: { id: string }[]) => new Set(list.map((one) => one.id)).size === list.length;
const lines = z.array(line).max(MAX_LINES).refine(unique);

const rounding = z.strictObject({
  stepPaise: z.union([z.literal(100), z.literal(1000), z.literal(5000)]),
  mode: z.enum(['nearest', 'up']),
});
const gst = z.strictObject({ enabled: z.boolean(), rateBasisPoints: z.number().int().min(0).max(MAX_GST_BASIS_POINTS) });

const category = z.strictObject({ id, name: text(MAX_NAME_LENGTH), ratePaisePerGram: positive.optional(), lines });

const pieceInput = z.strictObject({ method: z.literal('piece_rate'), typedPricePaise: positive.optional(), rounding, gst });
const calculatorInput = z.strictObject({
  method: z.literal('calculator'),
  weightCentigrams: positive.optional(),
  ratePaisePerGram: positive.optional(),
  lines,
  typedPricePaise: positive.optional(),
  rounding,
  gst,
});

const itemName = text(MAX_NAME_LENGTH);
const item = z.discriminatedUnion('method', [
  z.strictObject({ id, name: itemName, method: z.literal('piece_rate'), typedPricePaise: positive.optional(), saved: pieceInput }),
  z.strictObject({
    id,
    name: itemName,
    method: z.literal('calculator'),
    categoryId: id,
    /** The category the saved price was worked out from, which may since have been removed. */
    savedCategory: z.strictObject({ id, name: text(MAX_NAME_LENGTH) }),
    weightCentigrams: positive.optional(),
    typedPricePaise: positive.optional(),
    /** What the saved price is worked out from. */
    saved: calculatorInput,
  }),
]);

const practice = z
  .strictObject({
    rounding,
    gst,
    categories: z.array(category).min(1).max(MAX_PRACTICE_CATEGORIES).refine(unique),
    items: z.array(item).min(1).max(MAX_PRACTICE_ITEMS).refine(unique),
  })
  .refine((data) =>
    data.items.every((one) => one.method !== 'calculator' || data.categories.some((c) => c.id === one.categoryId)),
  );

export interface PracticeCategory {
  id: string;
  name: string;
  ratePaisePerGram?: number | undefined;
  lines: ChargeLine[];
}

/** `saved` is what the item's saved price is worked out from. */
export type PracticeItem = { id: string; name: string; typedPricePaise?: number | undefined } & (
  | { method: 'piece_rate'; saved: PieceRateInput }
  | {
      method: 'calculator';
      categoryId: string;
      /** The category the saved price was worked out from. */
      savedCategory: CategoryRef;
      weightCentigrams?: number | undefined;
      saved: CalculatorInput;
    }
);

export interface PracticeData {
  rounding: RoundingRule;
  gst: GstSetting;
  categories: PracticeCategory[];
  items: PracticeItem[];
}

/** A new object every time. All of it is made up. */
export function samplePractice(): PracticeData {
  const roundingRule = { stepPaise: 100 as const, mode: 'nearest' as const };
  const noGst = { enabled: false, rateBasisPoints: 300 };
  const charges = (): ChargeLine[] => [
    { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true },
    { id: 'making', name: 'Making charge', basis: 'per_gram', value: 2000, customerVisible: true },
  ];
  return {
    rounding: { ...roundingRule },
    gst: { ...noGst },
    categories: [{ id: 'practice-category', name: 'Practice 92.5', ratePaisePerGram: 10000, lines: charges() }],
    items: [
      {
        id: 'practice-toe-ring',
        name: 'Practice toe ring',
        method: 'piece_rate',
        typedPricePaise: 50000,
        saved: { method: 'piece_rate', typedPricePaise: 50000, rounding: { ...roundingRule }, gst: { ...noGst } },
      },
      {
        id: 'practice-kada',
        name: 'Practice kada',
        method: 'calculator',
        categoryId: 'practice-category',
        savedCategory: { id: 'practice-category', name: 'Practice 92.5' },
        weightCentigrams: 2410,
        saved: {
          method: 'calculator',
          weightCentigrams: 2410,
          ratePaisePerGram: 10000,
          lines: charges(),
          rounding: { ...roundingRule },
          gst: { ...noGst },
        },
      },
    ],
  };
}

/** The item as it would be priced with the practice settings now. Empty boxes are left out. */
export function practiceInput(data: PracticeData, one: PracticeItem): PriceInput {
  const typed = one.typedPricePaise === undefined ? {} : { typedPricePaise: one.typedPricePaise };
  const settings = { rounding: { ...data.rounding }, gst: { ...data.gst } };
  if (one.method === 'piece_rate') return { method: 'piece_rate', ...typed, ...settings };
  const from = data.categories.find((c) => c.id === one.categoryId);
  return {
    method: 'calculator',
    ...(one.weightCentigrams === undefined ? {} : { weightCentigrams: one.weightCentigrams }),
    ...(from?.ratePaisePerGram === undefined ? {} : { ratePaisePerGram: from.ratePaisePerGram }),
    lines: structuredClone(from?.lines ?? []),
    ...typed,
    ...settings,
  };
}

export type PracticeRow = ExplainedRow & { inputs: ChangeInputs };

/** Every item's saved price beside its price with the changes, from `comparePrices`. */
export function practiceRows(data: PracticeData): PracticeRow[] {
  const compared = data.items.map((one) => ({ id: one.id, before: one.saved, after: practiceInput(data, one) }));
  return comparePrices(compared).map((row, index) => {
    const one = data.items[index]!;
    const category =
      one.method === 'calculator' ? { before: one.savedCategory, after: categoryRef(data, one.categoryId) } : undefined;
    return { ...row, inputs: { before: compared[index]!.before, after: compared[index]!.after, category } };
  });
}

function categoryRef(data: PracticeData, categoryId: string): CategoryRef {
  return { id: categoryId, name: data.categories.find((c) => c.id === categoryId)!.name };
}

/** The rows of the publish list. */
export const isListed = (row: PracticeRow) => row.changed || row.typedPriceAffected;

const withoutOwnPrice = <T extends { typedPricePaise?: number | undefined }>(from: T): T => {
  const copy = { ...from };
  delete copy.typedPricePaise;
  return copy;
};

/**
 * Practice "publish": a ticked row saves its proposed price, dropping a calculator item's own
 * price. An unticked row, an unlisted row or a row with no new price keeps what is saved.
 */
export function publishPractice(data: PracticeData, ticked: ReadonlySet<string>): { data: PracticeData; published: string[] } {
  const going = new Set(practiceRows(data).filter((row) => ticked.has(row.id) && isListed(row) && row.proposed.ok).map((row) => row.id));
  const items = data.items.map((one): PracticeItem => {
    if (!going.has(one.id)) return one;
    const input = practiceInput(data, one);
    if (one.method === 'piece_rate') return { ...one, saved: input as PieceRateInput };
    const savedCategory = categoryRef(data, one.categoryId);
    return { ...withoutOwnPrice(one), savedCategory, saved: withoutOwnPrice(input as CalculatorInput) };
  });
  return { data: { ...data, items }, published: [...going] };
}

/** Saves one item exactly as it stands, including a price typed by hand. */
export function saveOwnPrice(data: PracticeData, itemId: string): PracticeData {
  const row = practiceRows(data).find((one) => one.id === itemId);
  if (!row?.after.ok || row.inputs.after.typedPricePaise === undefined) return data;
  const saved = (one: PracticeItem): PracticeItem =>
    one.method === 'calculator'
      ? { ...one, saved: row.inputs.after as CalculatorInput, savedCategory: categoryRef(data, one.categoryId) }
      : { ...one, saved: row.inputs.after as PieceRateInput };
  return { ...data, items: data.items.map((one) => (one.id === itemId ? saved(one) : one)) };
}

export interface CategorySource {
  name: string;
  ratePaisePerGram: number;
  lines: ChargeLine[];
}

const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('');

function freeName(data: PracticeData, name: string): string {
  const taken = new Set(data.categories.map((c) => c.name));
  if (!taken.has(name)) return name;
  for (let number = 2; ; number += 1) {
    const ending = ` (copy ${number})`;
    const next = `${name.slice(0, MAX_NAME_LENGTH - ending.length)}${ending}`;
    if (!taken.has(next)) return next;
  }
}

/** Adds a separate copy of a category to practice. Later changes to either do not reach the other. */
export function copyCategory(
  data: PracticeData,
  source: CategorySource,
): { ok: true; data: PracticeData; id: string; name: string } | { ok: false; message: string } {
  if (data.categories.length >= MAX_PRACTICE_CATEGORIES) {
    return { ok: false, message: `Practice holds at most ${MAX_PRACTICE_CATEGORIES} categories. Remove one first.` };
  }
  const copy = category.safeParse({
    id: `copy-${randomId()}`,
    name: freeName(data, source.name),
    ratePaisePerGram: source.ratePaisePerGram,
    lines: structuredClone(source.lines),
  });
  if (!copy.success) return { ok: false, message: 'This category could not be copied into practice.' };
  const added = copy.data as PracticeCategory;
  return { ok: true, data: { ...data, categories: [...data.categories, added] }, id: added.id, name: added.name };
}

/** Removes a practice category, unless a practice piece uses it. */
export function removeCategory(data: PracticeData, categoryId: string): PracticeData {
  if (data.items.some((one) => one.method === 'calculator' && one.categoryId === categoryId)) return data;
  return { ...data, categories: data.categories.filter((c) => c.id !== categoryId) };
}

export type PracticeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

/** The browser's storage, or null where even asking for it is refused. */
export function deviceStorage(): PracticeStorage {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export interface Loaded {
  data: PracticeData;
  /** Something the person should know, in plain words. */
  warning: string | null;
}

export function loadPractice(storage: PracticeStorage): Loaded {
  const samples = (warning: string | null): Loaded => ({ data: samplePractice(), warning });
  let stored: string | null;
  try {
    if (!storage) return samples(NO_STORAGE);
    stored = storage.getItem(PRACTICE_KEY);
  } catch {
    return samples(NO_STORAGE);
  }
  if (stored === null) return samples(null);
  try {
    if (stored.length > MAX_STORED_LENGTH) return samples(UNREADABLE);
    const parsed = practice.safeParse(JSON.parse(stored));
    // Checked above; the cast only settles how optional fields are typed.
    return parsed.success ? { data: parsed.data as PracticeData, warning: null } : samples(UNREADABLE);
  } catch {
    // Not JSON, or nested too deeply to read.
    return samples(UNREADABLE);
  }
}

/** Keeps practice on this device. Returns a warning if it could not. */
export function savePractice(storage: PracticeStorage, data: PracticeData): string | null {
  try {
    if (!storage) return NOT_KEPT;
    storage.setItem(PRACTICE_KEY, JSON.stringify(data));
    return null;
  } catch {
    return NOT_KEPT;
  }
}

export function resetPractice(storage: PracticeStorage): Loaded {
  try {
    if (!storage) return { data: samplePractice(), warning: NOT_REMOVED };
    storage.removeItem(PRACTICE_KEY);
    return { data: samplePractice(), warning: null };
  } catch {
    return { data: samplePractice(), warning: NOT_REMOVED };
  }
}

/** Notes, on this device only, that this person has changed something in practice. */
export function markTried(storage: PracticeStorage, userId: string): void {
  try {
    storage?.setItem(triedKey(userId), 'yes');
  } catch {
    // Not kept: the guide's step simply stays unticked.
  }
}

export function hasTried(storage: PracticeStorage, userId: string): boolean {
  try {
    return storage?.getItem(triedKey(userId)) === 'yes';
  } catch {
    return false;
  }
}

/** The same for practice products. */
export function markTriedProducts(storage: PracticeStorage, userId: string): void {
  try {
    storage?.setItem(triedProductsKey(userId), 'yes');
  } catch {
    // Not kept: the guide's step simply stays unticked.
  }
}

export function hasTriedProducts(storage: PracticeStorage, userId: string): boolean {
  try {
    return storage?.getItem(triedProductsKey(userId)) === 'yes';
  } catch {
    return false;
  }
}
