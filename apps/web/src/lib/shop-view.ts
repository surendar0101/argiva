/**
 * The shop's lists as rules: what the page address asks for, which products it keeps and in what
 * order, and what the home page picks. Pure, and safe for the browser: it takes only types from
 * `catalog.ts`, so the database never comes along.
 */
import { canAdd, type FinishType, type PurityGrade } from '@argiva/domain';
import type { CatalogProduct, Category } from './catalog';
import type { ShopPhoto } from './shop-photos';

export type Sort = 'new' | 'price-up' | 'price-down';

export interface ShopQuery {
  silver?: PurityGrade;
  finish?: FinishType;
  occasion?: string;
  collection?: string;
  minRupees?: number;
  maxRupees?: number;
  inStock: boolean;
  sort: Sort;
  show: number;
  giftFor?: string;
}

export const PAGE_SIZE = 24;
const MAX_PAGES = 10;
/** The most a list shows at once; past that the shopper narrows it. */
export const MOST_SHOWN = PAGE_SIZE * MAX_PAGES;
const MAX_WORD = 60;
const HOME_NEW = 6;

/** In the order they are offered. */
const SILVER: readonly PurityGrade[] = ['92.5', '80', '60', 'other'];
const FINISHES: readonly FinishType[] = ['plain', 'oxidised', 'rose_gold'];
const SORTS: readonly Sort[] = ['price-up', 'price-down'];

type Params = Record<string, string | string[] | undefined>;

const first = (params: Params, key: string): string | undefined => {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
};

const word = (value: string | undefined): string | undefined => {
  const text = value?.trim();
  return text && text.length <= MAX_WORD ? text : undefined;
};

/** A positive whole number written in digits, or nothing. */
const whole = (value: string | undefined): number | undefined => {
  if (value === undefined || !/^\d{1,9}$/.test(value)) return undefined;
  const number = Number(value);
  return number > 0 ? number : undefined;
};

export function parseShopQuery(params: Params): ShopQuery {
  const silver = SILVER.find((grade) => grade === first(params, 'silver'));
  const finish = FINISHES.find((one) => one === first(params, 'finish'));
  const sort = SORTS.find((one) => one === first(params, 'sort'));
  const occasion = word(first(params, 'occasion'));
  const collection = word(first(params, 'collection'));
  const giftFor = word(first(params, 'for'));
  let minRupees = whole(first(params, 'min'));
  let maxRupees = whole(first(params, 'max'));
  // Typed the wrong way round: the shopper still means the range between the two.
  if (minRupees !== undefined && maxRupees !== undefined && minRupees > maxRupees) [minRupees, maxRupees] = [maxRupees, minRupees];
  const asked = whole(first(params, 'show'));
  return {
    ...(silver ? { silver } : {}),
    ...(finish ? { finish } : {}),
    ...(occasion ? { occasion } : {}),
    ...(collection ? { collection } : {}),
    ...(minRupees === undefined ? {} : { minRupees }),
    ...(maxRupees === undefined ? {} : { maxRupees }),
    inStock: first(params, 'stock') === '1',
    sort: sort ?? 'new',
    show: asked === undefined ? PAGE_SIZE : Math.min(MAX_PAGES, Math.ceil(asked / PAGE_SIZE)) * PAGE_SIZE,
    ...(giftFor ? { giftFor } : {}),
  };
}

/** The address part after `?`, without the `?`; only what differs from the start. */
export function shopQueryString(query: ShopQuery): string {
  const out = new URLSearchParams();
  if (query.silver) out.set('silver', query.silver);
  if (query.finish) out.set('finish', query.finish);
  if (query.occasion) out.set('occasion', query.occasion);
  if (query.collection) out.set('collection', query.collection);
  if (query.minRupees !== undefined) out.set('min', String(query.minRupees));
  if (query.maxRupees !== undefined) out.set('max', String(query.maxRupees));
  if (query.inStock) out.set('stock', '1');
  if (query.sort !== 'new') out.set('sort', query.sort);
  if (query.show !== PAGE_SIZE) out.set('show', String(query.show));
  if (query.giftFor) out.set('for', query.giftFor);
  return out.toString();
}

/** What a page is called: gifts get their own title; anything else is all the silver. */
export function giftHeading(giftFor: string | undefined): string {
  const who = giftFor?.toLowerCase();
  if (who === 'mother' || who === 'sister' || who === 'friend') return `Gifts for your ${who}`;
  return who === 'myself' ? 'A gift for yourself' : 'All silver';
}

const inStock = (product: CatalogProduct): boolean => product.options.some(canAdd);

const byName = (a: CatalogProduct, b: CatalogProduct): number => a.name.localeCompare(b.name);
const stamp = (product: CatalogProduct): number => product.publishedAt?.getTime() ?? Number.NEGATIVE_INFINITY;
/** Newest first, then by name. */
const newestFirst = (a: CatalogProduct, b: CatalogProduct): number => {
  const [x, y] = [stamp(a), stamp(b)];
  return x === y ? byName(a, b) : x < y ? 1 : -1;
};

function sorted(products: CatalogProduct[], sort: Sort): CatalogProduct[] {
  if (sort === 'new') return [...products].sort(newestFirst);
  const sign = sort === 'price-up' ? 1 : -1;
  return [...products].sort((a, b) => {
    const [x, y] = [a.price?.paise ?? null, b.price?.paise ?? null];
    if (x === null || y === null) return x === y ? newestFirst(a, b) : x === null ? 1 : -1;
    return x === y ? newestFirst(a, b) : (x - y) * sign;
  });
}

const alphabetical = (values: Iterable<string>): string[] => [...new Set(values)].sort((a, b) => a.localeCompare(b));

export function filterChoices(products: CatalogProduct[]): {
  silver: PurityGrade[];
  finish: FinishType[];
  occasions: string[];
  collections: { slug: string; name: string }[];
  minRupees: number | null;
  maxRupees: number | null;
  anySoldOut: boolean;
} {
  const collections = new Map<string, string>();
  for (const product of products) collections.set(product.categorySlug, product.categoryName);
  const prices = products.flatMap((product) => (product.price ? [product.price.paise] : []));
  return {
    silver: SILVER.filter((grade) => products.some((product) => product.purity === grade)),
    finish: FINISHES.filter((one) => products.some((product) => product.finish === one)),
    occasions: alphabetical(products.flatMap((product) => product.occasions)),
    collections: [...collections]
      .map(([slug, name]) => ({ slug, name }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug)),
    minRupees: prices.length ? Math.floor(Math.min(...prices) / 100) : null,
    maxRupees: prices.length ? Math.ceil(Math.max(...prices) / 100) : null,
    anySoldOut: products.some((product) => !inStock(product)),
  };
}

export function shopPageOf(products: CatalogProduct[], query: ShopQuery): { items: CatalogProduct[]; total: number; more: number } {
  const kept = products.filter((product) => {
    if (query.silver && product.purity !== query.silver) return false;
    if (query.finish && product.finish !== query.finish) return false;
    if (query.occasion && !product.occasions.includes(query.occasion)) return false;
    if (query.collection && product.categorySlug !== query.collection) return false;
    if (query.minRupees !== undefined || query.maxRupees !== undefined) {
      const paise = product.price?.paise ?? null;
      if (paise === null) return false;
      if (query.minRupees !== undefined && paise < query.minRupees * 100) return false;
      if (query.maxRupees !== undefined && paise > query.maxRupees * 100) return false;
    }
    return !query.inStock || inStock(product);
  });
  const items = sorted(kept, query.sort).slice(0, query.show);
  return { items, total: kept.length, more: kept.length - items.length };
}

export function homeViewOf(
  products: CatalogProduct[],
  categories: Category[],
  shelvesRupees: readonly number[],
): { newest: CatalogProduct[]; shelves: number[]; occasions: string[]; collections: { category: Category; photo: ShopPhoto | null }[] } {
  const newestFirstList = sorted(products, 'new');
  const addable = newestFirstList.filter(inStock);
  return {
    newest: addable.slice(0, HOME_NEW),
    shelves: shelvesRupees.filter((rupees) => addable.some((product) => (product.price?.paise ?? Infinity) <= rupees * 100)),
    occasions: alphabetical(products.flatMap((product) => product.occasions)),
    collections: categories.map((category) => ({
      category,
      photo: newestFirstList.find((product) => product.categorySlug === category.slug && product.photo)?.photo ?? null,
    })),
  };
}
