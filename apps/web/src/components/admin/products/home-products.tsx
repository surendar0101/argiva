import { can, changeMode } from '@argiva/domain';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { sizeName, STATE_LABELS, TRACKING_LABELS } from '../../../lib/product-labels';
import type { ListChip } from '../../../server/admin/product-list';
import type { ProductFilter, ProductSummary } from '../../../server/admin/product-reads';
import styles from '../admin.module.css';
import { LinkPending } from '../frame/waiting';

/** How many of each list Today shows; the rest are on the Products screen. */
const SHOWN = 5;

/** The chip of the Products screen that holds each list. */
const CHIP: Record<ProductFilter, ListChip> = {
  draft: 'draft',
  published: 'live',
  waiting_price: 'needs_price',
  low_stock: 'low_stock',
  archived: 'archived',
};

function ProductList({
  title,
  filter,
  all,
  products,
  empty,
  hint,
  step = '',
  detail,
}: {
  title: string;
  filter: ProductFilter;
  /** Names this list in the link to all of it. */
  all: string;
  products: ProductSummary[];
  empty: string;
  hint: string;
  /** The product step where this is dealt with. */
  step?: '' | '/price' | '#section-sizes' | '#section-publish';
  detail?: (product: ProductSummary) => ReactNode;
}) {
  const id = `home-${filter}`;
  return (
    <section aria-labelledby={id} className={styles.productList}>
      <h2 id={id}>{title}</h2>
      {products.length === 0 ? (
        <p>{empty}</p>
      ) : (
        <>
          <p className={styles.hint}>{hint}</p>
          <ul className={styles.people}>
            {products.slice(0, SHOWN).map((product) => (
              <li key={product.id} className={styles.card}>
                <Link className={styles.cardLink} href={`/admin/products/${product.id}${step}`}>
                  {product.name}
                  <LinkPending />
                </Link>
                <ul className={styles.facts}>
                  <li>{product.code}</li>
                  <li>{TRACKING_LABELS[product.tracking]}</li>
                  {product.state === 'published' && filter !== 'published' ? <li data-tone="live">{STATE_LABELS.published}</li> : null}
                </ul>
                {detail?.(product)}
              </li>
            ))}
          </ul>
          {products.length > SHOWN ? (
            <p className={styles.links}>
              <Link href={`/admin/products?chip=${CHIP[filter]}`}>See all {products.length} {all} in Products<LinkPending /></Link>
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

export function lowDetail(product: ProductSummary) {
  if (product.tracking === 'piece') {
    const count = product.availablePieces;
    return (
      <p className={styles.email}>
        {count} {count === 1 ? 'piece' : 'pieces'} available (limit {product.stockLimit})
      </p>
    );
  }
  return (
    <p className={styles.email}>
      {product.lowSizes.map((size) => `${sizeName(size.label)}: ${size.quantity} left`).join('; ')} (limit {product.stockLimit})
    </p>
  );
}

/** Drafts, items waiting for a price, low stock and published products, each only for a role that can do something about it. */
export function HomeProducts({ role, products }: { role: string; products: ProductSummary[] }) {
  return (
    <>
      {can(role, 'products.edit') ? (
        <ProductList
          title="Drafts"
          filter="draft"
          all="drafts"
          products={products.filter((product) => product.state === 'draft')}
          empty="No drafts."
          hint="Products not finished yet. Open one to carry on."
        />
      ) : null}
      {can(role, 'products.price') ? (
        <ProductList
          title="Waiting for a price"
          filter="waiting_price"
          all="waiting for a price"
          products={products.filter((product) => product.waitingPrice)}
          empty="Nothing is waiting for a price."
          hint={
            changeMode(role) === 'request'
              ? 'Open one to send its price to the Owner. One you have already sent stays here until the Owner approves it.'
              : 'Open one to set its price.'
          }
          step="/price"
        />
      ) : null}
      {can(role, 'stock.edit') ? (
        <ProductList
          title="Low stock"
          filter="low_stock"
          all="low on stock"
          products={products.filter((product) => product.lowStock)}
          empty="Nothing is low on stock."
          hint="Open one to update its stock."
          step="#section-sizes"
          detail={lowDetail}
        />
      ) : null}
      {can(role, 'products.manage') ? (
        <ProductList
          title="Published"
          filter="published"
          all="published"
          products={products.filter((product) => product.state === 'published')}
          empty="Nothing is published."
          hint="Published: shoppers can see them in the shop."
          step="#section-publish"
        />
      ) : null}
    </>
  );
}
