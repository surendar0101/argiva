'use client';

import { Button } from '@argiva/ui';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import styles from './admin.module.css';
import { useHydrated } from './use-hydrated';

/** The parts of any form answer that a form shows. */
export interface ShownState {
  status: string;
  message?: string;
  field?: string;
}

interface FormInfo {
  id: string;
  /** The input the current error is about. */
  field: string | undefined;
  message: string | undefined;
}

const FormContext = createContext<FormInfo>({ id: 'form', field: undefined, message: undefined });

/**
 * The admin form pattern. Errors are announced, tied to their input and given focus. What was
 * typed stays after a refusal. Until the page is ready the button is off, and the form posts
 * (never a query string), so nothing typed can end up in the address.
 */
export function AdminForm({
  state,
  pending,
  onSubmit,
  submitLabel,
  clearOn,
  children,
}: {
  state: ShownState;
  pending: boolean;
  onSubmit: (data: FormData) => void;
  submitLabel: string;
  /** The answer status after which the form is emptied. */
  clearOn?: string;
  children: ReactNode;
}) {
  const id = useId();
  const hydrated = useHydrated();
  const form = useRef<HTMLFormElement>(null);
  const formError = useRef<HTMLParagraphElement>(null);
  const message = state.status === 'error' ? state.message : undefined;
  const field = state.status === 'error' ? state.field : undefined;

  useEffect(() => {
    if (clearOn && state.status === clearOn) form.current?.reset();
    if (state.status !== 'error') return;
    const input = state.field ? form.current?.elements.namedItem(state.field) : null;
    if (input instanceof HTMLElement) input.focus();
    else formError.current?.focus();
  }, [state, clearOn]);

  return (
    <form
      ref={form}
      className={styles.form}
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) onSubmit(new FormData(event.currentTarget));
      }}
    >
      <FormContext.Provider value={{ id, field, message }}>
        {message && !field ? (
          <p ref={formError} className={styles.error} role="alert" tabIndex={-1}>
            {message}
          </p>
        ) : null}
        {children}
        <Button type="submit" disabled={!hydrated} aria-disabled={pending || undefined}>
          {submitLabel}
        </Button>
        <span className="argiva-visually-hidden" role="status">
          {pending ? 'Working…' : ''}
        </span>
      </FormContext.Provider>
    </form>
  );
}

/**
 * Ties a message to one of the fields inside, for fields that are not in an `AdminForm` (the
 * playground, which sends nothing). Ids are unique to each use, so field names may repeat.
 */
export function FieldProblem({ field, message, children }: { field?: string | undefined; message?: string | undefined; children: ReactNode }) {
  const id = useId();
  return <FormContext.Provider value={{ id, field, message }}>{children}</FormContext.Provider>;
}

function useField(name: string, hasHint: boolean) {
  const { id, field, message } = useContext(FormContext);
  const inputId = `${id}-${name}`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const invalid = field === name;
  const describedBy = [hasHint ? hintId : '', invalid ? errorId : ''].filter(Boolean).join(' ');
  return {
    inputId,
    hintId,
    error: invalid ? (
      <p id={errorId} className={styles.error} role="alert">
        {message}
      </p>
    ) : null,
    control: {
      id: inputId,
      name,
      'aria-invalid': invalid || undefined,
      'aria-describedby': describedBy || undefined,
    },
  };
}

/** The one-line explanation under a label, tied to its box. */
function Hint({ id, children }: { id: string; children: string | undefined }) {
  return children ? (
    <p id={id} className={styles.hint}>
      {children}
    </p>
  ) : null;
}

export function Field({ name, label, hint, ...input }: InputHTMLAttributes<HTMLInputElement> & { name: string; label: ReactNode; hint?: string }) {
  const { inputId, hintId, error, control } = useField(name, Boolean(hint));
  return (
    <div className={styles.field}>
      <label htmlFor={inputId}>{label}</label>
      <Hint id={hintId}>{hint}</Hint>
      <input className={styles.input} {...input} {...control} />
      {error}
    </div>
  );
}

export function TextAreaField({
  name,
  label,
  hint,
  ...area
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { name: string; label: ReactNode; hint?: string }) {
  const { inputId, hintId, error, control } = useField(name, Boolean(hint));
  return (
    <div className={styles.field}>
      <label htmlFor={inputId}>{label}</label>
      <Hint id={hintId}>{hint}</Hint>
      <textarea className={styles.input} rows={3} {...area} {...control} />
      {error}
    </div>
  );
}

export function SelectField({
  name,
  label,
  hint,
  children,
  ...select
}: SelectHTMLAttributes<HTMLSelectElement> & { name: string; label: ReactNode; hint?: string }) {
  const { inputId, hintId, error, control } = useField(name, Boolean(hint));
  return (
    <div className={styles.field}>
      <label htmlFor={inputId}>{label}</label>
      <Hint id={hintId}>{hint}</Hint>
      <select className={styles.input} {...select} {...control}>
        {children}
      </select>
      {error}
    </div>
  );
}

export function CheckboxField({
  name,
  label,
  hint,
  value = 'yes',
  defaultChecked,
}: {
  name: string;
  label: string;
  hint?: string;
  value?: string;
  defaultChecked?: boolean;
}) {
  const { inputId, hintId, error, control } = useField(name, Boolean(hint));
  return (
    <div className={styles.field}>
      <label className={styles.checkbox} htmlFor={inputId}>
        <input type="checkbox" value={value} defaultChecked={defaultChecked} {...control} />
        <span>{label}</span>
      </label>
      <Hint id={hintId}>{hint}</Hint>
      {error}
    </div>
  );
}
