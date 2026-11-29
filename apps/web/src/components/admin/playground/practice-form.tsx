'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type FocusEvent, type FormEvent, type ReactNode } from 'react';
import type { Read } from '../../../lib/pricing-form';
import { FieldProblem } from '../admin-form';
import styles from '../admin.module.css';

/** Typing pauses this long before the box being typed in is called wrong. */
const QUIET_MS = 800;

const ReadAgain = createContext<() => void>(() => {});

/** Reads the boxes of the surrounding group again, for changes that raise no event. */
export const useReadAgain = () => useContext(ReadAgain);

/**
 * A group of practice boxes. It is never sent anywhere: each change is read in the browser and
 * handed on. A box that cannot be read exactly keeps the last good value and says why beside it,
 * once the person leaves it, or stops typing in it. Boxes not yet reached are not complained about.
 */
export function PracticeForm<T>({
  name,
  label,
  read,
  onRead,
  onValidity,
  children,
}: {
  /** Tells this group apart from the others when reporting that it is wrong. */
  name: string;
  /** Names the group for screen readers. */
  label: string;
  read: (data: FormData) => Read<T>;
  onRead: (value: T) => void;
  onValidity: (name: string, valid: boolean) => void;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [problem, setProblem] = useState<{ message: string; field?: string | undefined } | null>(null);
  const [shown, setShown] = useState(false);
  /** The box the current problem is about. */
  const wrongField = useRef<string | undefined>(undefined);
  const latest = useRef({ read, onRead, onValidity });
  useEffect(() => {
    latest.current = { read, onRead, onValidity };
  });
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      latest.current.onValidity(name, true);
    },
    [name],
  );

  const apply = useCallback(() => {
    if (!form.current) return;
    clearTimeout(timer.current);
    const result = latest.current.read(new FormData(form.current));
    latest.current.onValidity(name, result.ok);
    if (result.ok) {
      setProblem(null);
      setShown(false);
      wrongField.current = undefined;
      latest.current.onRead(result.input);
    } else {
      setProblem({ message: result.message, field: result.field });
      if (result.field !== wrongField.current) setShown(false);
      wrongField.current = result.field;
      timer.current = setTimeout(() => {
        const box = document.activeElement;
        if (box instanceof HTMLInputElement && box.name === result.field && box.value) setShown(true);
      }, QUIET_MS);
    }
  }, [name]);

  const send = (event: FormEvent) => {
    // Enter in a box must not send anything.
    event.preventDefault();
    setShown(true);
  };
  const leave = (event: FocusEvent) => {
    if (event.target.getAttribute('name') === wrongField.current) setShown(true);
  };
  const visible = shown ? problem : null;

  return (
    <form ref={form} className={styles.form} method="post" noValidate aria-label={label} onSubmit={send} onChange={apply} onBlur={leave}>
      <FieldProblem field={visible?.field} message={visible?.message}>
        <ReadAgain.Provider value={apply}>{children}</ReadAgain.Provider>
        {visible && !visible.field ? (
          <p className={styles.error} role="alert">
            {visible.message}
          </p>
        ) : null}
      </FieldProblem>
    </form>
  );
}
