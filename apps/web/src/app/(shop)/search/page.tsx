import { getConfig } from '@argiva/config';
import { Button } from '@argiva/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductTile } from '../../../components/shop/product-tile';
import { RememberSearch } from '../../../components/shop/remember-search';
import { NothingFound } from '../../../components/shop/search-help';
import { getCategories, getSearchProducts } from '../../../lib/catalog';
import { leadFirst } from '../../../lib/collection-copy';
import { MOST_SHOWN } from '../../../lib/shop-view';
import { getWhatsapp } from '../../../server/shop-settings';
import { shopContent } from '../../../shop-content';
import styles from './page.module.css';

/** Pictures in the first row of a phone: on screen at once, so not left to load lazily. */
const FIRST_SCREEN = 2;

interface SearchPageProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

/**
 * A page of the shopper's own words: never in search results. Setting robots here replaces the
 * site-wide setting, so following links has to be repeated: production only.
 */
export function generateMetadata(): Metadata {
  return { title: 'Search', robots: { index: false, follow: getConfig().appEnv === 'production' } };
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = await searchParams;
  const rawQuery = Array.isArray(params.q) ? params.q[0] ?? '' : params.q ?? '';
  const query = rawQuery.trim();
  const products = query ? await getSearchProducts(query) : [];
  // Both are read for the header and footer of this same page, so asking again costs nothing.
  const nothing = query && products.length === 0 ? await Promise.all([getCategories(), getWhatsapp()]) : null;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Search silver</h1>
      </header>

      <form className={styles.searchForm} action="/search" method="get" role="search">
        <label htmlFor="search-query">Search products</label>
        <div className={styles.searchControls}>
          <input
            id="search-query"
            name="q"
            type="search"
            defaultValue={query}
            placeholder="Search silver"
            autoComplete="off"
          />
          <Button type="submit">Search</Button>
        </div>
      </form>

      {query ? <RememberSearch words={query} /> : null}

      {!query ? (
        <div className={styles.empty}>
          <p className={styles.status} role="status">
            Enter a product name, finish, silver composition or code to search.
          </p>
          <h2 id="suggested-searches" className={styles.label}>
            Try searching for
          </h2>
          <ul className={styles.words} aria-labelledby="suggested-searches">
            {shopContent.suggestedSearches.map((word) => (
              <li key={word}>
                <Link href={`/search?q=${encodeURIComponent(word)}`} className={styles.word}>
                  {word}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : nothing ? (
        <div className={styles.results}>
          <p className="argiva-visually-hidden" role="status">
            Nothing found for “{query}”.
          </p>
          <NothingFound query={query} collections={leadFirst(nothing[0])} whatsappNumber={nothing[1]?.number} />
        </div>
      ) : (
        <section className={styles.results} aria-label={`Search results for ${query}`}>
          <p className={styles.status} role="status">
            {products.length === MOST_SHOWN ? 'The first ' : null}
            {products.length} {products.length === 1 ? 'piece' : 'pieces'} for “{query}”
          </p>
          <ul className={styles.grid}>
            {products.map((product, index) => (
              <li key={product.id}>
                <ProductTile product={product} eager={index < FIRST_SCREEN} titleAs="h2" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
