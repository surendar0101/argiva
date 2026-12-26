'use client';

import { Button } from '@argiva/ui';
import { useState } from 'react';
import { MAX_SIZE_VALUES } from '../../../lib/pricing-limits';
import type { SizeListView, TagKind, TagView } from '../../../server/admin/lists';
import { CheckboxField, Field } from '../admin-form';
import styles from '../admin.module.css';
import { useHydrated } from '../use-hydrated';
import { StepForm, type FormAction } from './step-form';

interface Entry {
  key: string;
  id?: string;
  label: string;
  retired: boolean;
}

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16)).join('');

/** The sizes of one list, in order. */
function SizeValues({ initial }: { initial: Entry[] }) {
  const [entries, setEntries] = useState(initial);
  const hydrated = useHydrated();

  const move = (index: number, by: -1 | 1) => {
    const to = index + by;
    if (to < 0 || to >= entries.length) return;
    const next = [...entries];
    const [entry] = next.splice(index, 1);
    next.splice(to, 0, entry!);
    setEntries(next);
  };

  return (
    <>
      <p className={styles.hint}>
        Sizes appear in this order. A removed size that a product uses is kept and marked retired, so nothing is lost.
      </p>
      {entries.map((entry, index) => {
        const number = index + 1;
        const button = (label: string, onClick: () => void, off = false) => (
          <Button variant="outline" disabled={!hydrated} aria-disabled={off || undefined} onClick={onClick}>
            {label}
          </Button>
        );
        return (
          <fieldset key={entry.key} className={styles.line}>
            <legend>Size {number}</legend>
            <input type="hidden" name="valueKey" value={entry.key} />
            {entry.id ? <input type="hidden" name={`valueId-${entry.key}`} value={entry.id} /> : null}
            <Field name={`label-${entry.key}`} label={`Size ${number}`} hint="As you write it, for example 12 or 2.4." defaultValue={entry.label} autoComplete="off" />
            <CheckboxField
              name={`retired-${entry.key}`}
              label={`Retire size ${number}`}
              hint="A retired size is no longer offered for products."
              defaultChecked={entry.retired}
            />
            <div className={styles.actions}>
              {button(`Move size ${number} up`, () => move(index, -1), index === 0)}
              {button(`Move size ${number} down`, () => move(index, 1), index === entries.length - 1)}
              {button(`Remove size ${number}`, () => setEntries(entries.filter((one) => one.key !== entry.key)))}
            </div>
          </fieldset>
        );
      })}
      <div className={styles.actions}>
        <Button
          variant="outline"
          disabled={!hydrated}
          onClick={() => {
            if (entries.length < MAX_SIZE_VALUES) setEntries([...entries, { key: newKey(), label: '', retired: false }]);
          }}
        >
          Add a size
        </Button>
      </div>
    </>
  );
}

/** Adds a size list (no `list`) or changes one. */
export function SizeListForm({ action, list }: { action: FormAction; list?: SizeListView }) {
  const [added, setAdded] = useState(0);
  return (
    <StepForm
      action={async (data) => {
        const answer = await action(data);
        if (!list && answer.status === 'saved') setAdded((count) => count + 1);
        return answer;
      }}
      submitLabel={list ? `Save ${list.name}` : 'Add size list'}
      clearOnSave={!list}
    >
      {list ? (
        <>
          <input type="hidden" name="id" value={list.id} />
          <input type="hidden" name="expectedVersion" value={list.version} />
        </>
      ) : null}
      <div key={list?.version ?? added} className={styles.form}>
        <Field name="name" label="Name of the list" hint="For example Ring sizes." defaultValue={list?.name ?? ''} autoComplete="off" />
        <SizeValues initial={(list?.values ?? []).map((value) => ({ ...value, key: value.id }))} />
      </div>
    </StepForm>
  );
}

const TAG_WORDS: Record<TagKind, { name: string; hint: string; add: string }> = {
  occasion: { name: 'Occasion', hint: 'For example Wedding or Everyday.', add: 'Add occasion' },
  style: { name: 'Style', hint: 'For example Temple or Minimal.', add: 'Add style' },
};

/** Adds an occasion or style (no `tag`), or renames or retires one. */
export function TagForm({ action, kind, tag }: { action: FormAction; kind: TagKind; tag?: TagView }) {
  const words = TAG_WORDS[kind];
  return (
    <StepForm action={action} submitLabel={tag ? `Save ${tag.name}` : words.add} clearOnSave={!tag}>
      <input type="hidden" name="kind" value={kind} />
      {tag ? <input type="hidden" name="id" value={tag.id} /> : null}
      <Field
        name="name"
        label={tag ? `${words.name} name` : `New ${words.name.toLowerCase()}`}
        hint={words.hint}
        defaultValue={tag?.name ?? ''}
        autoComplete="off"
      />
      {tag ? (
        <CheckboxField
          name="retired"
          label={`Retire ${tag.name}`}
          hint="A retired one is no longer offered. Products that have it keep it."
          defaultChecked={tag.retired}
        />
      ) : null}
    </StepForm>
  );
}

export function LowStockForm({ action, limit }: { action: FormAction; limit: number }) {
  return (
    <StepForm action={action} submitLabel="Save limit">
      <Field
        name="limit"
        label="Overall low-stock limit"
        hint="Low means this many or fewer are left: in any one size when all are the same, or in available pieces when each one is different. It starts at 1. A product’s own limit comes first. A product where each one is different shows only once it has had a piece. An archived product never shows."
        defaultValue={limit}
        inputMode="numeric"
        autoComplete="off"
      />
    </StepForm>
  );
}
