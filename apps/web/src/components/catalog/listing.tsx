import Link from 'next/link';
import type { ReactNode } from 'react';
import type { CatalogProduct } from '../../lib/catalog';
import { filterChoices, shopPageOf, type ShopQuery } from '../../lib/shop-view';
import { ProductTile } from '../shop/product-tile';
import { appliedFilters, hrefOf } from './applied-filters';
import { FilterSheet } from './filter-sheet';
import styles from './listing.module.css';
import { ShowMore } from './show-more';

interface ListingProps {
  title: string;
  /** One line (or a short paragraph) under the title. */
  intro?: ReactNode;
  /** Above the title, for example breadcrumbs. */
  before?: ReactNode;
  /** Everything the page is about, before the address's filters. */
  products: CatalogProduct[];
  query: ShopQuery;
  /** The page's own address, without `?`. */
  basePath: string;
  showCollections: boolean;
  /** Said when there is nothing at all here and no filter in force. */
  emptyMessage: string;
}

/** A page of products: title, count, "Filter and sort", filters in force, tiles and "Show 24 more". Server side. */
export function Listing({ title, intro, before, products, query, basePath, showCollections, emptyMessage }: ListingProps) {
  const choices = filterChoices(products);
  const { items, total, more } = shopPageOf(products, query);
  const applied = appliedFilters(query, choices.collections);
  const clearHref = hrefOf(basePath, { inStock: false, sort: 'new', show: 24, ...(query.giftFor ? { giftFor: query.giftFor } : {}) });
  const bare = products.length === 0 && applied.length === 0;
  const noun = total === 1 ? 'product' : 'products';

  return (
    <main className={styles.page}>
      {before}
      <header className={styles.head}>
        <h1>{title}</h1>
        {intro ? <p className={styles.intro}>{intro}</p> : null}
      </header>

      {bare ? (
        <p className={styles.empty}>{emptyMessage}</p>
      ) : (
        <>
          <div className={styles.bar}>
            <p className={styles.count} role="status">
              {total === 0 ? '0 products' : more > 0 ? `Showing ${items.length} of ${total} ${noun}` : `${total} ${noun}`}
            </p>
            <FilterSheet action={basePath} query={query} choices={choices} showCollections={showCollections} />
          </div>

          {applied.length > 0 ? (
            <ul className={styles.chips} aria-label="Filters applied">
              {applied.map((filter) => (
                <li key={filter.key}>
                  <Link className={styles.chip} scroll={false} href={hrefOf(basePath, filter.without)} aria-label={`Remove filter: ${filter.label}`}>
                    {filter.label}
                    <span aria-hidden="true">×</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}

          {items.length === 0 ? (
            <div className={styles.none}>
              <p>Nothing matches yet.</p>
              <Link className={styles.clear} scroll={false} href={clearHref}>
                Clear filters
              </Link>
            </div>
          ) : (
            <>
              <ul className={styles.grid}>
                {items.map((product) => (
                  <li key={product.id}>
                    <ProductTile product={product} titleAs="h2" />
                  </li>
                ))}
              </ul>
              <ShowMore basePath={basePath} query={query} shown={items.length} more={more} />
            </>
          )}
        </>
      )}
    </main>
  );
}
