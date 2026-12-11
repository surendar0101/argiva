import type { FinishType, PurityGrade } from '@argiva/domain';
import { formatInr } from '@argiva/ui';
import { shopQueryString, PAGE_SIZE, type ShopQuery, type Sort } from '../../lib/shop-view';

export const SORT_LABELS: Record<Sort, string> = {
  new: 'New first',
  'price-up': 'Price, low to high',
  'price-down': 'Price, high to low',
};

/** The purity grade a shopper filters by; what a piece is made of is only ever said by its own label. */
export const SILVER_LABELS: Record<PurityGrade, string> = { '92.5': '92.5%', '80': '80%', '60': '60%', other: 'Other' };

export const FINISH_LABELS: Record<FinishType, string> = { plain: 'Plain', oxidised: 'Oxidised', rose_gold: 'Rose Gold' };

export interface AppliedFilter {
  key: string;
  label: string;
  /** The query with only this filter taken off, back at the first page. */
  without: ShopQuery;
}

/** The query with some filters dropped (keys left out, not set to undefined) and the page put back. */
function drop(query: ShopQuery, ...keys: (keyof ShopQuery)[]): ShopQuery {
  const kept: Record<string, unknown> = { ...query, show: PAGE_SIZE };
  for (const key of keys) delete kept[key];
  return kept as unknown as ShopQuery;
}

/** The address of a page with the filters in `query`. */
export const hrefOf = (basePath: string, query: ShopQuery): string => {
  const text = shopQueryString(query);
  return text ? `${basePath}?${text}` : basePath;
};

/** Every filter in force, as a removable chip. A filter nothing has is still listed, so it can be taken off. */
export function appliedFilters(query: ShopQuery, collections: readonly { slug: string; name: string }[]): AppliedFilter[] {
  const out: AppliedFilter[] = [];
  if (query.silver) out.push({ key: 'silver', label: `${SILVER_LABELS[query.silver]} silver`, without: drop(query, 'silver') });
  if (query.finish) out.push({ key: 'finish', label: FINISH_LABELS[query.finish], without: drop(query, 'finish') });
  if (query.occasion) out.push({ key: 'occasion', label: query.occasion, without: drop(query, 'occasion') });
  if (query.collection) {
    const name = collections.find((one) => one.slug === query.collection)?.name ?? query.collection;
    out.push({ key: 'collection', label: name, without: drop(query, 'collection') });
  }
  const { minRupees: min, maxRupees: max } = query;
  if (min !== undefined || max !== undefined) {
    const label =
      min !== undefined && max !== undefined
        ? `${formatInr(min * 100)} to ${formatInr(max * 100)}`
        : min !== undefined
          ? `From ${formatInr(min * 100)}`
          : `Up to ${formatInr((max as number) * 100)}`;
    out.push({ key: 'price', label, without: drop(query, 'minRupees', 'maxRupees') });
  }
  if (query.inStock) out.push({ key: 'stock', label: 'In stock only', without: { ...query, inStock: false, show: PAGE_SIZE } });
  return out;
}
