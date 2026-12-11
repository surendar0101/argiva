'use client';

import type { FinishType, PurityGrade } from '@argiva/domain';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useRef, type FormEvent } from 'react';
import { PAGE_SIZE, parseShopQuery, shopQueryString, type ShopQuery, type Sort } from '../../lib/shop-view';
import { FINISH_LABELS, hrefOf, SILVER_LABELS, SORT_LABELS } from './applied-filters';
import styles from './filter-sheet.module.css';

export interface SheetChoices {
  silver: PurityGrade[];
  finish: FinishType[];
  occasions: string[];
  collections: { slug: string; name: string }[];
  minRupees: number | null;
  maxRupees: number | null;
  anySoldOut: boolean;
}

interface FilterSheetProps {
  /** Where the form goes: the page's own address. */
  action: string;
  query: ShopQuery;
  choices: SheetChoices;
  /** The collection choice shows on the shop page and not on a collection page. */
  showCollections: boolean;
}

const SORTS: Sort[] = ['new', 'price-up', 'price-down'];

/** A choice the list has, plus the one in force, which must stay offered so it can be taken off. */
function offered<T>(have: readonly T[], inForce: T | undefined): T[] {
  return inForce === undefined || have.includes(inForce) ? [...have] : [...have, inForce];
}

function Chips<T extends string>({
  name,
  legend,
  items,
  label,
  checked,
}: {
  name: string;
  legend: string;
  items: readonly T[];
  label: (item: T) => string;
  checked: T | undefined;
}) {
  return (
    <fieldset className={styles.group}>
      <legend>{legend}</legend>
      <div className={styles.chips}>
        <label className={styles.chip}>
          <input type="radio" name={name} value="" defaultChecked={checked === undefined} />
          <span>Any</span>
        </label>
        {items.map((item) => (
          <label className={styles.chip} key={item}>
            <input type="radio" name={name} value={item} defaultChecked={checked === item} />
            <span>{label(item)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * "Filter and sort": a button that opens a sheet holding a plain GET form. Applying goes through the
 * router without scrolling; the page itself is rendered on the server from the address.
 */
export function FilterSheet({ action, query, choices, showCollections }: FilterSheetProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const dialogId = `${titleId}-sheet`;

  const silver = offered(choices.silver, query.silver);
  const finish = offered(choices.finish, query.finish);
  const occasions = offered(choices.occasions, query.occasion);
  const collections = choices.collections.some((one) => one.slug === query.collection) || !query.collection
    ? choices.collections
    : [...choices.collections, { slug: query.collection, name: query.collection }];
  const priceVaries = choices.minRupees !== null && choices.maxRupees !== null && choices.minRupees !== choices.maxRupees;
  const priceInForce = query.minRupees !== undefined || query.maxRupees !== undefined;

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params: Record<string, string> = {};
    for (const [key, value] of data) if (typeof value === 'string') params[key] = value;
    // A changed filter starts the list again: the form never carries `show`.
    const text = shopQueryString(parseShopQuery(params));
    router.push(text ? `${action}?${text}` : action, { scroll: false });
    dialogRef.current?.close();
  }

  return (
    <>
      {/* `commandfor` and `command` let the browser open the sheet with no script; the handler serves the rest. */}
      <button
        ref={opener}
        type="button"
        className={styles.open}
        aria-haspopup="dialog"
        {...({ commandfor: dialogId, command: 'show-modal' } as object)}
        onClick={() => {
          const dialog = dialogRef.current;
          if (dialog && !dialog.open) dialog.showModal();
        }}
      >
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <path d="M3 5.5h14M3 10h14M3 14.5h14" />
          <circle cx="7" cy="5.5" r="1.7" fill="var(--argiva-color-surface-page)" />
          <circle cx="13" cy="10" r="1.7" fill="var(--argiva-color-surface-page)" />
          <circle cx="8.5" cy="14.5" r="1.7" fill="var(--argiva-color-surface-page)" />
        </svg>
        Filter and sort
      </button>
      {/* The click handler only serves pointer users on the backdrop; Escape and Close serve keyboards. */}
      <dialog
        id={dialogId}
        ref={dialogRef}
        className={styles.sheet}
        aria-labelledby={titleId}
        onClose={() => opener.current?.focus()}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
      >
        {/* Keyed by the address, so the fields start again from what is in force when a filter is taken off. */}
        <form key={shopQueryString(query)} method="get" action={action} onSubmit={apply} className={styles.form}>
          <div className={styles.head}>
            <h2 id={titleId} className={styles.title}>
              Filter and sort
            </h2>
            <button type="button" className={styles.close} aria-label="Close" onClick={() => dialogRef.current?.close()}>
              ×
            </button>
          </div>
          {query.giftFor ? <input type="hidden" name="for" value={query.giftFor} /> : null}

          <div className={styles.body}>
            <fieldset className={styles.group}>
              <legend>Sort by</legend>
              <div className={styles.chips}>
                {SORTS.map((sort) => (
                  <label className={styles.chip} key={sort}>
                    <input type="radio" name="sort" value={sort} defaultChecked={query.sort === sort} />
                    <span>{SORT_LABELS[sort]}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {silver.length > 1 || query.silver ? (
              <Chips name="silver" legend="Silver" items={silver} label={(grade) => SILVER_LABELS[grade]} checked={query.silver} />
            ) : null}
            {finish.length > 1 || query.finish ? (
              <Chips name="finish" legend="Finish" items={finish} label={(one) => FINISH_LABELS[one]} checked={query.finish} />
            ) : null}

            {occasions.length > 0 ? (
              <div className={styles.field}>
                <label htmlFor={`${titleId}-occasion`}>Occasion</label>
                <select id={`${titleId}-occasion`} name="occasion" defaultValue={query.occasion ?? ''}>
                  <option value="">Any</option>
                  {occasions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {showCollections && (collections.length > 1 || query.collection) ? (
              <div className={styles.field}>
                <label htmlFor={`${titleId}-collection`}>Collection</label>
                <select id={`${titleId}-collection`} name="collection" defaultValue={query.collection ?? ''}>
                  <option value="">All collections</option>
                  {collections.map((one) => (
                    <option key={one.slug} value={one.slug}>
                      {one.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {priceVaries || priceInForce ? (
              <div className={styles.prices}>
                <div className={styles.field}>
                  <label htmlFor={`${titleId}-min`}>Lowest price (₹)</label>
                  <input
                    id={`${titleId}-min`}
                    name="min"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    defaultValue={query.minRupees}
                    placeholder={choices.minRupees === null ? undefined : String(choices.minRupees)}
                  />
                </div>
                <div className={styles.field}>
                  <label htmlFor={`${titleId}-max`}>Highest price (₹)</label>
                  <input
                    id={`${titleId}-max`}
                    name="max"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    defaultValue={query.maxRupees}
                    placeholder={choices.maxRupees === null ? undefined : String(choices.maxRupees)}
                  />
                </div>
              </div>
            ) : null}

            {choices.anySoldOut || query.inStock ? (
              <label className={styles.check}>
                <input type="checkbox" name="stock" value="1" defaultChecked={query.inStock} />
                In stock only
              </label>
            ) : null}
          </div>

          <div className={styles.foot}>
            <button type="submit" className={styles.apply}>
              Show results
            </button>
            <Link
              className={styles.clear}
              scroll={false}
              href={hrefOf(action, { inStock: false, sort: 'new', show: PAGE_SIZE, ...(query.giftFor ? { giftFor: query.giftFor } : {}) })}
              onClick={() => dialogRef.current?.close()}
            >
              Clear all
            </Link>
          </div>
        </form>
      </dialog>
    </>
  );
}
