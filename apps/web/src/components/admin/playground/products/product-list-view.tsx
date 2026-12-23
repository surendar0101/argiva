'use client';

/** The practice products, searched and filtered as the real list is, with its low-stock warning. */
import { can } from '@argiva/domain';
import { Button } from '@argiva/ui';
import { useId, useState } from 'react';
import { STATE_LABELS, TRACKING_LABELS, STATE_TONES } from '../../../../lib/product-labels';
import type { ProductFilter } from '../../../../server/admin/product-reads';
import styles from '../../admin.module.css';
import { lowDetail } from '../../products/home-products';
import own from '../playground.module.css';
import type { PracticeProducts, TryAs } from './types';
import { practiceSummaries } from './views';

const FILTERS: [ProductFilter | '', string][] = [
  ['', 'All'],
  ['draft', 'Draft'],
  ['published', 'Published'],
  ['waiting_price', 'Waiting for a price'],
  ['low_stock', 'Low stock'],
  ['archived', 'Archived'],
];

export function ProductListView({
  state,
  tryAs,
  onNew,
  onOpen,
}: {
  state: PracticeProducts;
  tryAs: TryAs;
  onNew: () => void;
  onOpen: (id: string) => void;
}) {
  const id = useId();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ProductFilter | ''>('');
  const products = practiceSummaries(state, { search, filter: filter || undefined });
  return (
    <>
      <p>Made-up products to practise on. Choose one, or make your own.</p>
      {can(tryAs, 'products.edit') ? (
        <div className={own.start}>
          <Button onClick={onNew}>New practice product</Button>
        </div>
      ) : null}
      <div className={styles.field}>
        <label htmlFor={`${id}-search`}>Search by name or code</label>
        <input id={`${id}-search`} className={styles.input} type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-filter`}>Show</label>
        <select id={`${id}-filter`} className={styles.input} value={filter} onChange={(event) => setFilter(event.target.value as ProductFilter | '')}>
          {FILTERS.map(([value, label]) => (
            <option key={label} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {products.length === 0 ? <p>No products match.</p> : null}
      <ul className={styles.people}>
        {products.map((product) => (
          <li key={product.id} className={styles.card}>
            <h3>
              <Button variant="outline" onClick={() => onOpen(product.id)}>
                {product.name}
              </Button>
            </h3>
            <ul className={styles.facts}>
              <li>{product.code}</li>
              <li>{product.categoryName}</li>
              <li data-tone={STATE_TONES[product.state]}>{STATE_LABELS[product.state]}</li>
              <li>{TRACKING_LABELS[product.tracking]}</li>
              {product.waitingPrice ? <li data-tone="needs">Waiting for a price</li> : null}
              {product.lowStock ? <li data-tone="needs">Low stock</li> : null}
            </ul>
            {product.lowStock ? lowDetail(product) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
