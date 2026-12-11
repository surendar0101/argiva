import type { ShopPrice } from '@argiva/domain';

/** What `GET /search-suggestions?q=` answers, and what the search panel reads. */
export interface SearchSuggestions {
  products: { slug: string; name: string; price: ShopPrice | null; thumb: string | null; sample: boolean }[];
  collections: { slug: string; name: string }[];
}
