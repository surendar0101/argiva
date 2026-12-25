/** The words of the product page, and how a stored value is said. */
import { generateCompositionLabel, type PurityGrade } from '@argiva/domain';
import type { FinishType } from '@argiva/db';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { weightText } from '../../../lib/rupees';
import type { Elsewhere, FieldName } from '../saves/engine';

export const LABELS: Record<FieldName, string> = {
  name: 'Name',
  categoryId: 'Category',
  code: 'Code',
  silver: 'Silver',
  description: 'Description',
  careInstructions: 'Care',
  purityVerified: 'Purity tested (I have proof)',
  soldAsPair: 'Sold as a pair',
  occasionIds: 'Occasions',
  styleIds: 'Styles',
  returnEligibility: 'Return eligibility',
  dimensions: 'Dimensions',
  shippingWeightCentigrams: 'Shipping weight (grams)',
  packageNote: 'Package note',
  searchTitle: 'Search title',
  searchDescription: 'Search description',
  lowStockLimit: 'Low-stock limit',
  shownFields: 'What customers see',
};

export const BASICS = ['name', 'categoryId', 'code', 'silver', 'description', 'careInstructions'] as const;

export const LIVE_LOCK = 'Live products are changed by the Owner or a Manager.';
export const ARCHIVED_LOCK = 'This product is archived. Bring it back as a draft to change it.';

export const fieldId = (field: FieldName): string => `product-${field}`;

const PURITY_SHORT: Record<PurityGrade, string> = { '92.5': '92.5%', '80': '80%', '60': '60%', other: 'Other' };
const FINISH_SHORT: Record<FinishType, string> = { plain: 'plain', oxidised: 'oxidised', rose_gold: 'rose gold' };
export const silverWords = (purity: PurityGrade, finish: FinishType): string => `${PURITY_SHORT[purity]} ${FINISH_SHORT[finish]}`;

type Named = { id: string; name: string };
/** The choices, and the charge lines this product can show, so that they can be named. */
export type PageChoices = ProductChoices & { ownLines?: Named[] };

export function withOwnLines(
  choices: ProductChoices | null,
  product: { silverCategoryId: string | null; ownCharges: { added: Named[] } },
): PageChoices | null {
  const silver = choices?.silver.find((one) => one.id === product.silverCategoryId);
  return choices && { ...choices, ownLines: [...(silver?.lines ?? []), ...product.ownCharges.added] };
}

/** The names of these ids, and how many have none here: never left out, as that would read as another value. */
function names(list: Named[] | undefined, ids: string[], kind: string): string[] {
  const found = (list ?? []).filter((item) => ids.includes(item.id));
  const unknown = ids.length - found.length;
  const rest = unknown ? [`${unknown} ${kind}${unknown === 1 ? ' (name' : 's (names'} not loaded)`] : [];
  return [...found.map((item) => item.name), ...rest];
}

/** A field's value in words: for a locked product and for the other side of a clash. */
export function valueWords(field: FieldName, value: unknown, choices: PageChoices | null): string {
  if (value === null || value === undefined || value === '') return 'Nothing';
  if (field === 'categoryId') return choices?.categories.find((one) => one.id === value)?.name ?? 'A category';
  if (field === 'occasionIds') return names(choices?.occasions, value as string[], 'occasion').join(', ') || 'None';
  if (field === 'styleIds') return names(choices?.styles, value as string[], 'style').join(', ') || 'None';
  if (field === 'silver') {
    const silver = value as { silverCategoryId?: string; purity?: PurityGrade; finish?: FinishType };
    if (silver.purity && silver.finish) return silverWords(silver.purity, silver.finish);
    const category = choices?.silver.find((one) => one.id === silver.silverCategoryId);
    return category ? `${category.name} (${generateCompositionLabel(category)})` : 'A silver type';
  }
  if (field === 'shippingWeightCentigrams') return weightText(value as number);
  if (field === 'shownFields') {
    const shown = value as { weight: boolean; perPair: boolean; breakdownLineIds: string[] };
    const own = choices?.ownLines ?? [];
    const every = [...own, ...(choices?.silver.flatMap((one) => one.lines) ?? []).filter((line) => !own.some((one) => one.id === line.id))];
    const lines = names(every, shown.breakdownLineIds, 'charge line');
    const parts = [shown.weight && 'weight', shown.perPair && 'price per pair', lines.length && `charge lines: ${lines.join(', ')}`];
    return parts.filter(Boolean).join(', ') || 'Nothing extra';
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return typeof value === 'string' || typeof value === 'number' ? `${value}` : 'Something';
}

/** Both sides of a clash. The values differ, so where their words do not, the other side says so. */
export function clashWords(field: FieldName, mine: unknown, theirs: unknown, choices: PageChoices | null): [string, string] {
  const here = valueWords(field, mine, choices);
  const there = valueWords(field, theirs, choices);
  return [here, here === there ? `${there}, not the same as here` : there];
}

/** A part of the product that is not a field, as it is said, with its own "was" or "were". */
const PARTS: Record<Elsewhere['what'], { name: string; was: string }> = {
  sizes: { name: 'the sizes and stock', was: 'The sizes and stock were changed' },
  photos: { name: 'the photos', was: 'The photos were changed' },
  pieces: { name: 'the pieces', was: 'The pieces were changed' },
  charges: { name: 'the charges', was: 'The charges were changed' },
  setup: { name: 'how it is counted or priced', was: 'How it is counted or priced was changed' },
  state: { name: 'whether it is live', was: 'Whether it is live was changed' },
};

/** "Ravi changed Care 2 min ago.", and for the person's own account never their name. */
export function changedWords(
  what: FieldName | Elsewhere['what'],
  { by, at, mine }: { by: string | null; at: string | null; mine?: boolean },
): string {
  const part = Object.hasOwn(PARTS, what) ? PARTS[what as Elsewhere['what']] : null;
  const name = part ? part.name : LABELS[what as FieldName];
  const when = at ? ` ${ago(at)}` : '';
  if (mine) return `You changed ${name} on another device${when}.`;
  if (by) return `${by} changed ${name}${when}.`;
  return `${part ? part.was : `${name} was changed`}${when}.`;
}

export function ago(at: string, now: number = Date.now()): string {
  const minutes = Math.round((now - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}
