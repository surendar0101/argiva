/**
 * One field's frame: its label, the control, and what has become of what was typed. Fields do not
 * speak to screen readers: the page's one status line does (saves/save-status.tsx).
 */
import { createContext, useContext, type ReactNode } from 'react';
import type { ProductChoices } from '../../../components/admin/products/choices';
import type { FieldName, FieldSnapshot } from '../saves/engine';
import { useField } from '../saves/use-field';
import styles from './page.module.css';
import { fieldId, LABELS, valueWords } from './words';

/** Opens the sheet with a clashing field's two values again. */
export const CompareContext = createContext<(name: FieldName) => void>(() => {});

export type FieldHandle = ReturnType<typeof useField>;

/** What a control needs so that it is named and its trouble is read with it. */
export function controlProps(name: FieldName, field: FieldSnapshot, problem?: string) {
  const bad = field.state === 'failed' || field.state === 'conflict' || Boolean(problem);
  return {
    id: fieldId(name),
    disabled: field.readOnly,
    'aria-invalid': bad || undefined,
    'aria-describedby': bad || field.state === 'queued' ? `${fieldId(name)}-state` : undefined,
  };
}

function clash(field: FieldSnapshot, words: (value: unknown) => string): string {
  const { theirs, mine, by, kept } = field.conflict!;
  const value = `“${words(theirs)}”`;
  if (kept) return `You typed ${value} here earlier and it was not saved. Both are kept, and neither is saved.`;
  if (mine) return `You changed this somewhere else. Saved there: ${value}. What is typed here is kept and is not saved.`;
  const who = by ? `${by} changed this.` : 'This was changed somewhere else.';
  return `${who} Saved there: ${value}. Yours is kept here and is not saved.`;
}

export function FieldState({
  name,
  field,
  choices,
  problem,
}: {
  name: FieldName;
  field: FieldHandle;
  choices: ProductChoices | null;
  /** Said by the control itself, about text it cannot read. */
  problem?: string | undefined;
}) {
  const { state } = field;
  const compare = useContext(CompareContext);
  return (
    <div id={`${fieldId(name)}-state`} data-testid={`state-${name}`} className={styles.state} data-s={problem ? 'failed' : state}>
      {problem ? <span>{problem}</span> : null}
      {state === 'saving' || state === 'slow' ? (
        <>
          <span className={styles.spinner} aria-hidden="true" />
          <span>{state === 'slow' ? 'Still saving…' : 'Saving…'}</span>
        </>
      ) : null}
      {state === 'saved' ? (
        <>
          <span aria-hidden="true">✓</span>
          <span>Saved</span>
        </>
      ) : null}
      {state === 'queued' ? <span>Waiting to save</span> : null}
      {state === 'failed' ? (
        <>
          <span>{field.message ? `Not saved. ${field.message}` : 'Not saved.'}</span>{' '}
          {field.canRetry ? (
            <button type="button" className={styles.link} onClick={field.retry}>
              Try again
            </button>
          ) : null}
        </>
      ) : null}
      {state === 'conflict' && field.conflict ? (
        <>
          <span>{clash(field, (value) => valueWords(name, value, choices))}</span>{' '}
          <button type="button" className={styles.link} onClick={() => compare(name)}>
            Compare
          </button>
        </>
      ) : null}
    </div>
  );
}

export function FieldBox({
  name,
  field,
  choices,
  problem,
  help,
  children,
}: {
  name: FieldName;
  field: FieldHandle;
  choices: ProductChoices | null;
  problem?: string | undefined;
  help?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <div className={styles.labelRow}>
        <label htmlFor={fieldId(name)}>{LABELS[name]}</label>
        {help}
      </div>
      {children}
      <FieldState name={name} field={field} choices={choices} problem={problem} />
    </div>
  );
}

/** A locked field: its label and value, as text. A value still kept here is the one shown. */
export function ReadOnly({ name, choices }: { name: FieldName; choices: ProductChoices | null }) {
  const field = useField(name);
  const words = valueWords(name, field.value, choices);
  return (
    <div className={styles.fact}>
      <dt>{LABELS[name]}</dt>
      <dd>{words === 'Nothing' ? 'Not entered' : words}</dd>
    </div>
  );
}

/** A field of typed text: saved after a pause and on leaving it. */
export function TextField({
  name,
  choices,
  area = false,
  maxLength,
  help,
  mono = false,
}: {
  name: FieldName;
  choices: ProductChoices | null;
  area?: boolean;
  maxLength?: number;
  help?: ReactNode;
  mono?: boolean;
}) {
  const field = useField(name);
  const common = {
    ...controlProps(name, field),
    className: mono ? `${styles.input} ${styles.mono}` : styles.input,
    value: (field.value as string | null) ?? '',
    maxLength,
    autoComplete: 'off',
    onBlur: field.blur,
  };
  return (
    <FieldBox name={name} field={field} choices={choices} help={help}>
      {area ? (
        <textarea {...common} rows={3} onChange={(event) => field.set(event.target.value)} />
      ) : (
        <input {...common} onChange={(event) => field.set(event.target.value)} spellCheck={!mono} />
      )}
    </FieldBox>
  );
}

/** A tick, saved at once. */
export function Tick({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={styles.tick}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
