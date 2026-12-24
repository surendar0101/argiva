/** The words of the product page, and how a stored value is said. */
import { generateCompositionLabel, type PurityGrade } from '@argiva/domain';
import type { FinishType } from '@argiva/db';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { weightText } from '../../../lib/rupees';
import type { FieldName } from '../saves/engine';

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
export const ARCHIVED_LOCK = 'This product is archived. Restore it to change it.';

export const fieldId = (field: FieldName): string => `product-${field}`;

const PURITY_SHORT: Record<PurityGrade, string> = { '92.5': '92.5%', '80': '80%', '60': '60%', other: 'Other' };
const FINISH_SHORT: Record<FinishType, string> = { plain: 'plain', oxidised: 'oxidised', rose_gold: 'rose gold' };
export const silverWords = (purity: PurityGrade, finish: FinishType): string => `${PURITY_SHORT[purity]} ${FINISH_SHORT[finish]}`;

/** A field's value in words: for a locked product and for the other side of a clash. */
export function valueWords(field: FieldName, value: unknown, choices: ProductChoices | null): string {
  const named = (list: { id: string; name: string }[] | undefined, ids: unknown) =>
    (list ?? [])
      .filter((item) => (ids as string[]).includes(item.id))
      .map((item) => item.name)
      .join(', ');
  if (value === null || value === undefined || value === '') return 'Nothing';
  if (field === 'categoryId') return named(choices?.categories, [value]) || 'A category';
  if (field === 'occasionIds') return named(choices?.occasions, value) || 'None';
  if (field === 'styleIds') return named(choices?.styles, value) || 'None';
  if (field === 'silver') {
    const silver = value as { silverCategoryId?: string; purity?: PurityGrade; finish?: FinishType };
    if (silver.purity && silver.finish) return silverWords(silver.purity, silver.finish);
    const category = choices?.silver.find((one) => one.id === silver.silverCategoryId);
    return category ? `${category.name} (${generateCompositionLabel(category)})` : 'A silver type';
  }
  if (field === 'shippingWeightCentigrams') return weightText(value as number);
  if (field === 'shownFields') {
    const shown = value as { weight: boolean; perPair: boolean; breakdownLineIds: string[] };
    const parts = [shown.weight && 'weight', shown.perPair && 'price per pair', shown.breakdownLineIds.length && 'charge lines'];
    return parts.filter(Boolean).join(', ') || 'Nothing extra';
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return typeof value === 'string' || typeof value === 'number' ? `${value}` : 'Something';
}

export function ago(at: string, now: number = Date.now()): string {
  const minutes = Math.round((now - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}
