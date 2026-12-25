/**
 * The list's address: what was searched, the chip, the sort and the filters. Written by the screen
 * and read back by `read-view.ts`.
 */
import type { FinishType, PurityGrade } from '@argiva/db';
import type { PricingMethod } from '@argiva/domain';
import { MAX_NAME_LENGTH } from '../../../lib/pricing-limits';
import type { ListChip, ListQuery, ListSort } from '../../../server/admin/product-list';

export type ListView = Omit<ListQuery, 'after' | 'q'> & { q: string };

export const PATH = '/admin/products';
/** The sort is remembered per device in a cookie, so that the server draws the right order at once. */
export const SORT_COOKIE = 'argiva_products_sort';

export const CHIP_LABELS: Record<ListChip, string> = {
  all: 'All',
  draft: 'Drafts',
  needs_price: 'Needs price',
  waiting: 'Waiting',
  low_stock: 'Low stock',
  on_offer: 'On offer',
  live: 'Live',
  archived: 'Archived',
};
export const SORT_LABELS: Record<ListSort, string> = {
  changed: 'Recently changed',
  name: 'Name A–Z',
  price: 'Price low to high',
  stock: 'Stock low first',
};

export const PURITIES = ['92.5', '80', '60', 'other'] as const satisfies readonly PurityGrade[];
export const FINISHES = ['plain', 'oxidised', 'rose_gold'] as const satisfies readonly FinishType[];
const FINISH_WORDS: Record<FinishType, string> = { plain: 'plain', oxidised: 'oxidised', rose_gold: 'rose-gold' };
export const silverName = ({ purity, finish }: ListView['silver'][number]): string =>
  `${purity === 'other' ? 'Other silver' : `${purity}%`} ${FINISH_WORDS[finish]}`;

export const METHOD_NAMES: Record<PricingMethod, string> = { piece_rate: 'Price typed', calculator: 'Price worked out from the weight' };

/** The server refuses control characters and long text; here they are dropped instead. */
export const cleanSearch = (text: string): string =>
  text
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, '')
    .trim()
    .slice(0, MAX_NAME_LENGTH)
    .trim();

/**
 * The address of a view. The sort is left out when it is what an address without one would give
 * anyway: `remembered` is this device's sort.
 */
export function addressOf(view: ListView, remembered?: ListSort): string {
  const params = new URLSearchParams();
  if (view.q) params.set('q', view.q);
  if (view.chip !== 'all') params.set('chip', view.chip);
  if (view.sort !== 'changed' || (remembered ?? 'changed') !== 'changed') params.set('sort', view.sort);
  for (const id of view.categoryIds) params.append('category', id);
  for (const { purity, finish } of view.silver) params.append('silver', `${purity}:${finish}`);
  if (view.method) params.set('method', view.method);
  if (view.noPhoto) params.set('nophoto', '1');
  const query = params.toString().replace(/\+/g, '%20');
  return query ? `${PATH}?${query}` : PATH;
}

export const toQuery = ({ q, ...view }: ListView, after?: string): ListQuery => ({ ...view, ...(q ? { q } : {}), ...(after ? { after } : {}) });

export const filterCount = (view: ListView): number =>
  view.categoryIds.length + view.silver.length + (view.method ? 1 : 0) + (view.noPhoto ? 1 : 0);

/** A filter sheet starts from no filters; the search, chip and sort are not filters. */
export const withoutFilters = (view: ListView): ListView => ({
  q: view.q,
  chip: view.chip,
  sort: view.sort,
  categoryIds: [],
  silver: [],
  noPhoto: false,
});
