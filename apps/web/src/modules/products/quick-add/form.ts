/** What is typed on the Quick add sheet: what would be sent of it, and what is still missing. */
import type { FinishType, PurityGrade } from '@argiva/db';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { MAX_QUANTITY, MAX_WEIGHT_CENTIGRAMS } from '../../../lib/pricing-limits';
import { sizeName } from '../../../lib/product-labels';
import { parseWeight, weightText } from '../../../lib/rupees';
import type { QuickAddInput } from '../../../server/admin/quick-add';
import { readPrice } from '../page/rows';

export interface Entry {
  quantity: string;
  price: string;
  weight: string;
}

export interface SizeEntry extends Entry {
  ticked: boolean;
}

export interface Typed {
  name: string;
  categoryId: string;
  code: string;
  /** "92.5|plain" for a typed price; a silver category's id when `byWeight`. */
  silver: string;
  /** "Work it out from the weight": the calculator, which needs a weight for every price. */
  byWeight: boolean;
  /** Empty for one size, which is `one`. */
  sizeListId: string;
  one: Entry;
  sizes: Record<string, SizeEntry>;
  description: string;
  care: string;
}

export const emptyEntry: Entry = { quantity: '1', price: '', weight: '' };
export const emptySize: SizeEntry = { ...emptyEntry, ticked: false };
export const emptyTyped = (code = ''): Typed => ({
  name: '',
  categoryId: '',
  code,
  silver: '',
  byWeight: false,
  sizeListId: '',
  one: emptyEntry,
  sizes: {},
  description: '',
  care: '',
});

export const offeredSizes = (choices: ProductChoices, sizeListId: string) =>
  (choices.sizeLists.find((list) => list.id === sizeListId)?.values ?? []).filter((value) => !value.retired);

export interface May {
  price: boolean;
  stock: boolean;
}

export type Sent = Pick<QuickAddInput, 'details' | 'sizes' | 'prices'>;

/** A box that cannot be read: `key` is the size's id or "one", `box` which of its boxes. */
export interface Problem {
  key: string;
  box: keyof Entry;
  words: string;
}

export function read(typed: Typed, choices: ProductChoices, may: May): { sent: Sent; problems: Problem[] } {
  const problems: Problem[] = [];
  const sizes: Sent['sizes'] = [];
  const prices: Sent['prices'] = [];
  const add = (key: string, sizeValueId: string | null, entry: Entry, name: string) => {
    const wrong = (box: keyof Entry, words: string) => problems.push({ key, box, words: `${name}: ${words}` });
    let quantity = 0;
    if (may.stock) {
      const text = entry.quantity.trim();
      if (/^\d+$/.test(text) && Number(text) <= MAX_QUANTITY) quantity = Number(text);
      else wrong('quantity', `Enter a whole number from 0 to ${MAX_QUANTITY}.`);
    }
    let weightCentigrams: number | undefined;
    if (may.price && typed.byWeight && entry.weight.trim()) {
      const parsed = parseWeight(entry.weight);
      if (!parsed.ok) wrong('weight', parsed.message);
      else if (parsed.centigrams < 1 || parsed.centigrams > MAX_WEIGHT_CENTIGRAMS) {
        wrong('weight', `Enter a weight of more than zero and at most ${weightText(MAX_WEIGHT_CENTIGRAMS)} g.`);
      } else weightCentigrams = parsed.centigrams;
    }
    sizes.push({ sizeValueId, quantity, ...(weightCentigrams === undefined ? {} : { weightCentigrams }) });
    if (may.price && entry.price.trim()) {
      const price = readPrice(entry.price);
      if ('problem' in price) wrong('price', price.problem);
      else prices.push({ sizeValueId, paise: price.paise });
    }
  };
  if (!typed.sizeListId) add('one', null, typed.one, 'One size');
  else {
    for (const size of offeredSizes(choices, typed.sizeListId)) {
      const entry = typed.sizes[size.id];
      if (entry?.ticked) add(size.id, size.id, entry, sizeName(size.label));
    }
  }
  const [purity, finish] = typed.silver.split('|') as [PurityGrade, FinishType];
  return {
    sent: {
      details: {
        name: typed.name.trim(),
        code: typed.code.trim(),
        categoryId: typed.categoryId,
        tracking: 'count',
        ...(typed.byWeight
          ? { method: 'calculator' as const, silverCategoryId: typed.silver }
          : { method: 'piece_rate' as const, ...(typed.silver ? { purity, finish } : {}) }),
        sizeListId: typed.sizeListId || null,
        description: typed.description,
        careInstructions: typed.care,
      },
      sizes,
      prices,
    },
    problems,
  };
}

const listed = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? ''));

/** What even a draft cannot be saved without. */
export const draftMissing = (typed: Typed): string[] => [
  ...(typed.name.trim() ? [] : ['a name']),
  ...(typed.categoryId ? [] : ['a category']),
  ...(typed.silver ? [] : ['a silver type']),
];

/** A price worked out by the calculator is refused without its weight. */
export const weightMissing = (typed: Typed, sent: Sent): string[] =>
  typed.byWeight && sent.prices.some((price) => !sent.sizes.find((size) => size.sizeValueId === price.sizeValueId)?.weightCentigrams)
    ? ['a weight']
    : [];

/** What it cannot be published without, in the order of the sheet. */
export function publishMissing(typed: Typed, sent: Sent, photos: number, may: May): string[] {
  return [
    ...(photos ? [] : ['a photo']),
    ...draftMissing(typed),
    ...weightMissing(typed, sent),
    ...(typed.sizeListId && !sent.sizes.length ? ['a size'] : may.price && !sent.prices.length ? ['a price'] : []),
    ...(typed.description.trim() ? [] : ['a description']),
    ...(typed.care.trim() ? [] : ['care instructions']),
  ];
}

export const reason = (missing: string[], taken: boolean, problems: Problem[]): string | null => {
  if (taken) return 'Change the code';
  if (problems.length) return problems[0]!.words;
  return missing.length ? `Add ${listed(missing)}` : null;
};

export const needs = (missing: string[]) => `A draft needs ${listed(missing)}`;
