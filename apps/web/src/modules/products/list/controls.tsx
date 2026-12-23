'use client';

/** The sort and filter sheets. */
import { useState } from 'react';
import { Sheet } from '../../../components/admin/frame/more-sheet';
import type { ListSort } from '../../../server/admin/product-list';
import styles from './list.module.css';
import {
  filterCount,
  FINISHES,
  METHOD_NAMES,
  PURITIES,
  silverName,
  SORT_LABELS,
  withoutFilters,
  type ListView,
} from './query';

export function SortSheet({
  sort,
  trigger,
  label,
  triggerClass,
  onSort,
}: {
  sort: ListSort;
  trigger: React.ReactNode;
  label?: string;
  triggerClass: string | undefined;
  onSort: (sort: ListSort) => void;
}) {
  return (
    <Sheet title="Sort" trigger={trigger} {...(label ? { triggerLabel: label } : {})} triggerClass={triggerClass}>
      {/* A button in such a form closes the dialog. */}
      <form method="dialog" className={styles.choices}>
        {(Object.entries(SORT_LABELS) as [ListSort, string][]).map(([value, words]) => (
          <button key={value} type="submit" className={styles.choice} aria-pressed={value === sort} onClick={() => onSort(value)}>
            {words}
          </button>
        ))}
      </form>
    </Sheet>
  );
}

const SILVER = PURITIES.flatMap((purity) => FINISHES.map((finish) => ({ purity, finish })));
const same = (a: ListView['silver'][number], b: ListView['silver'][number]) => a.purity === b.purity && a.finish === b.finish;

export function FilterSheet({
  view,
  categories,
  trigger,
  triggerClass,
  disabled,
  countFor,
  onApply,
}: {
  view: ListView;
  categories: { id: string; name: string }[];
  trigger: React.ReactNode;
  triggerClass: string | undefined;
  disabled: boolean;
  /** How many rows these filters would show; null when that cannot be asked. */
  countFor: (view: ListView) => Promise<number | null>;
  onApply: (view: ListView) => void;
}) {
  const [draft, setDraft] = useState(view);
  const [shown, setShown] = useState<{ of: ListView; count: number | null }>();

  const change = (next: ListView) => {
    setDraft(next);
    void countFor(next).then((count) => setShown({ of: next, count }));
  };
  const toggle = <T,>(list: T[], value: T, has: (one: T) => boolean) => (list.some(has) ? list.filter((one) => !has(one)) : [...list, value]);
  const count = shown?.of === draft ? shown.count : null;

  if (disabled) {
    return (
      <button type="button" className={triggerClass} aria-disabled="true">
        {trigger}
      </button>
    );
  }
  return (
    <Sheet title="Filters" trigger={trigger} triggerClass={triggerClass} panelClass={styles.right} onOpen={() => change(view)}>
      <fieldset className={styles.group}>
        <legend>Category</legend>
        {categories.map((category) => (
          <label key={category.id}>
            <input
              type="checkbox"
              checked={draft.categoryIds.includes(category.id)}
              onChange={() => change({ ...draft, categoryIds: toggle(draft.categoryIds, category.id, (id) => id === category.id) })}
            />
            {category.name}
          </label>
        ))}
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Silver</legend>
        {SILVER.map((silver) => (
          <label key={silverName(silver)}>
            <input
              type="checkbox"
              checked={draft.silver.some((one) => same(one, silver))}
              onChange={() => change({ ...draft, silver: toggle(draft.silver, silver, (one) => same(one, silver)) })}
            />
            {silverName(silver)}
          </label>
        ))}
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Price</legend>
        {(
          [
            [undefined, 'Both'],
            ['piece_rate', 'I type the price'],
            ['calculator', 'Work it out from the weight'],
          ] as const
        ).map(([method, words]) => (
          <label key={words}>
            <input
              type="radio"
              checked={draft.method === method}
              onChange={() => {
                const next = { ...draft };
                delete next.method;
                change(method ? { ...next, method } : next);
              }}
            />
            {words}
          </label>
        ))}
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="argiva-visually-hidden">Photo</legend>
        <label>
          <input type="checkbox" checked={draft.noPhoto} onChange={() => change({ ...draft, noPhoto: !draft.noPhoto })} />
          {/* The same words as the chip that removes it. */}
          Has no photo
        </label>
      </fieldset>
      <form method="dialog" className={styles.sheetFoot}>
        <button type="submit" className={styles.primary} onClick={() => onApply(draft)}>
          {count === null ? 'Show products' : `Show ${count}`}
        </button>
        <button
          type="button"
          className={styles.button}
          aria-disabled={!filterCount(draft) || undefined}
          onClick={() => filterCount(draft) && change(withoutFilters(draft))}
        >
          Clear
        </button>
      </form>
    </Sheet>
  );
}

/** The filters in use, each a button that takes it off. */
export function ActiveFilters({
  view,
  categories,
  disabled,
  onChange,
}: {
  view: ListView;
  categories: { id: string; name: string }[];
  disabled: boolean;
  onChange: (view: ListView) => void;
}) {
  if (!filterCount(view)) return null;
  const { method } = view;
  const withoutMethod = { ...view };
  delete withoutMethod.method;
  const active: [string, ListView][] = [
    ...view.categoryIds.map((id): [string, ListView] => [
      categories.find((category) => category.id === id)?.name ?? 'Category',
      { ...view, categoryIds: view.categoryIds.filter((one) => one !== id) },
    ]),
    ...view.silver.map((silver): [string, ListView] => [silverName(silver), { ...view, silver: view.silver.filter((one) => !same(one, silver)) }]),
    ...(method ? ([[METHOD_NAMES[method], withoutMethod]] as [string, ListView][]) : []),
    ...(view.noPhoto ? ([['Has no photo', { ...view, noPhoto: false }]] as [string, ListView][]) : []),
  ];
  return (
    <div className={styles.active} role="group" aria-label="Active filters">
      {active.map(([name, next]) => (
        <button key={name} type="button" className={styles.chip} aria-label={`Remove filter ${name}`}
          aria-disabled={disabled || undefined}
          onClick={() => !disabled && onChange(next)}
        >
          {name} <span aria-hidden="true">✕</span>
        </button>
      ))}
    </div>
  );
}
