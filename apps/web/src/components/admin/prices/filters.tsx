'use client';

import { useId } from 'react';
import styles from '../admin.module.css';
import own from './prices.module.css';
import type { CategoryChoice } from './types';

export interface Filter {
  shop: string;
  silver: string;
  search: string;
}

export const NO_FILTER: Filter = { shop: '', silver: '', search: '' };

/** Whether a row shows with these filters. Hiding a row never changes whether it is ticked. */
export function matches(filter: Filter, row: { productName: string; productCode: string; shopCategoryId: string | null; silverCategoryId?: string | null }): boolean {
  if (filter.shop && row.shopCategoryId !== filter.shop) return false;
  if (filter.silver && row.silverCategoryId !== filter.silver) return false;
  const words = filter.search.trim().toLowerCase();
  return !words || row.productName.toLowerCase().includes(words) || row.productCode.toLowerCase().includes(words);
}

/** Filters for the rows. Filtering is done here, on the page, so ticks are kept. */
export function Filters({
  filter,
  onChange,
  shopCategories,
  silverCategories,
}: {
  filter: Filter;
  onChange: (filter: Filter) => void;
  shopCategories: CategoryChoice[];
  /** Left out where it does not apply. */
  silverCategories?: CategoryChoice[] | undefined;
}) {
  const id = useId();
  const choose = (label: string, key: 'shop' | 'silver', choices: CategoryChoice[], all: string) => (
    <div className={`${styles.field} ${own.grow}`}>
      <label htmlFor={`${id}-${key}`}>{label}</label>
      <select id={`${id}-${key}`} className={styles.input} value={filter[key]} onChange={(event) => onChange({ ...filter, [key]: event.target.value })}>
        <option value="">{all}</option>
        {choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.name}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <div className={own.bar} role="search" aria-label="Filter prices">
      {shopCategories.length ? choose('Shop category', 'shop', shopCategories, 'All shop categories') : null}
      {silverCategories?.length ? choose('Silver category', 'silver', silverCategories, 'All silver categories') : null}
      <div className={`${styles.field} ${own.grow}`}>
        <label htmlFor={`${id}-search`}>Search by name or code</label>
        <input
          id={`${id}-search`}
          className={styles.input}
          type="search"
          maxLength={80}
          autoComplete="off"
          value={filter.search}
          onChange={(event) => onChange({ ...filter, search: event.target.value })}
        />
      </div>
    </div>
  );
}
