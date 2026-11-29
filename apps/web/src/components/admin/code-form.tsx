'use client';

import { useEffect, useRef, useState } from 'react';
import { AdminForm, Field } from './admin-form';
import styles from './admin.module.css';
import type { FormState } from './form-state';
import { useAdminAction } from './use-admin-action';

export function CodeForm({ action }: { action: (data: FormData) => Promise<FormState> }) {
  const { state, pending, run, clear } = useAdminAction(action);
  const [backup, setBackup] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const switched = useRef(false);

  // After switching between the two kinds of code, go to the new box.
  useEffect(() => {
    if (switched.current) wrapper.current?.querySelector<HTMLInputElement>('input[name="code"]')?.focus();
  }, [backup]);

  return (
    <div ref={wrapper} className={styles.form}>
      <AdminForm state={state} pending={pending} onSubmit={run} submitLabel="Continue">
        <input type="hidden" name="method" value={backup ? 'backup' : 'authenticator'} />
        {backup ? (
          <Field
            key="backup"
            name="code"
            label="Backup code"
            hint="One of the codes you saved during set-up, such as xxxxx-xxxxx. Each works once."
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        ) : (
          <Field
            key="authenticator"
            name="code"
            label="6-digit code"
            hint="Open your authenticator app and type the code for ARGIVA Silvers."
            inputMode="numeric"
            autoComplete="one-time-code"
            required
          />
        )}
      </AdminForm>
      <button
        type="button"
        className={styles.textButton}
        onClick={() => {
          switched.current = true;
          clear();
          setBackup(!backup);
        }}
      >
        {backup ? 'Use the code from your app instead' : 'Use a backup code instead'}
      </button>
    </div>
  );
}
