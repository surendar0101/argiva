/** The address read back, on the server. A mistyped or old address shows the list, never an error. */
import { isId } from '../../../server/admin/pricing-shared';
import type { ListChip } from '../../../server/admin/product-list';
import { CHIP_LABELS, cleanSearch, FINISHES, METHOD_NAMES, PURITIES, SORT_LABELS, type ListView } from './query';

/** What `?filter=` of the old screen is now called. Saved links still use it. */
const OLD_FILTERS: Record<string, ListChip> = {
  draft: 'draft',
  published: 'live',
  waiting_price: 'needs_price',
  low_stock: 'low_stock',
  archived: 'archived',
};

type Params = Record<string, string | string[] | undefined>;

const known = <K extends string>(value: string | undefined, labels: Record<K, unknown>): K | undefined =>
  value !== undefined && Object.hasOwn(labels, value) ? (value as K) : undefined;

export function readView(params: Params, remembered: string | undefined, canPrice: boolean): ListView {
  const all = (name: string) => [params[name] ?? []].flat();
  const one = (name: string) => all(name)[0];
  const chip = known(one('chip'), CHIP_LABELS) ?? OLD_FILTERS[one('filter') ?? ''] ?? 'all';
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
    categoryIds: all('category').filter(isId),
    silver,
    ...(method ? { method } : {}),
    noPhoto: one('nophoto') === '1',
  };
}
