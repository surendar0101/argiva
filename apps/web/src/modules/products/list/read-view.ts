/** The address read back, on the server. A mistyped or old address shows the list, never an error. */
import { isId } from '../../../server/admin/pricing-shared';
import type { ListChip } from '../../../server/admin/product-list';
import { CHIP_LABELS, cleanSearch, FINISHES, METHOD_NAMES, PURITIES, SORT_LABELS, type ListView } from './query';

/** What `?filter=` of the old screen is now called. Saved links still use it. */
const OLD_FILTERS = {
  draft: 'draft',
  published: 'live',
  waiting_price: 'needs_price',
  low_stock: 'low_stock',
  archived: 'archived',
} satisfies Record<string, ListChip>;

/** The most the server's list takes of each. */
const MAX_CATEGORIES = 100;
const MAX_SILVER = 20;

type Params = Record<string, string | string[] | undefined>;

const known = <K extends string>(value: string | undefined, labels: Record<K, unknown>): K | undefined =>
  value !== undefined && Object.hasOwn(labels, value) ? (value as K) : undefined;

export function readView(params: Params, remembered: string | undefined, canPrice: boolean): ListView {
  const all = (name: string) => [params[name] ?? []].flat();
  const one = (name: string) => all(name)[0];
  // Only our own words are looked up: "constructor" in an address must not find anything.
  const old = known(one('filter'), OLD_FILTERS);
  const chip = known(one('chip'), CHIP_LABELS) ?? (old ? OLD_FILTERS[old] : 'all');
  // Repeats are dropped and the rest cut off, so that the server never refuses a long address.
  const silver = all('silver').flatMap((value) => {
    const [purity, finish] = value.split(':');
    const found = {
      purity: PURITIES.find((known) => known === purity),
      finish: FINISHES.find((known) => known === finish),
    };
    return found.purity && found.finish ? [{ purity: found.purity, finish: found.finish }] : [];
  });
  const method = known(one('method'), METHOD_NAMES);
  return {
    q: cleanSearch(one('q') ?? one('search') ?? ''),
    chip: chip === 'waiting' && !canPrice ? 'all' : chip,
    sort: known(one('sort'), SORT_LABELS) ?? known(remembered, SORT_LABELS) ?? 'changed',
    categoryIds: [...new Set(all('category').filter(isId))].slice(0, MAX_CATEGORIES),
    silver: [...new Map(silver.map((one) => [`${one.purity}:${one.finish}`, one])).values()].slice(0, MAX_SILVER),
    ...(method ? { method } : {}),
    noPhoto: one('nophoto') === '1',
  };
}
