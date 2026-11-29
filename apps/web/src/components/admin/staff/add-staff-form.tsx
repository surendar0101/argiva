'use client';

import { AdminForm, Field, SelectField } from '../admin-form';
import styles from '../admin.module.css';
import type { StaffFormState } from '../form-state';
import { ROLE_OPTIONS } from '../roles';
import { useAdminAction } from '../use-admin-action';
import { TemporaryPassword } from './temporary-password';

export function AddStaffForm({ action }: { action: (data: FormData) => Promise<StaffFormState> }) {
  const { state, pending, run, clear } = useAdminAction(action);
  return (
    <div className={styles.form}>
      {state.status === 'password' ? <TemporaryPassword name={state.name} password={state.temporaryPassword} onDone={clear} /> : null}
      <AdminForm state={state} pending={pending} onSubmit={run} submitLabel="Add person" clearOn="password">
        <Field name="name" label="Name" autoComplete="off" required />
        <Field name="email" label="Email" type="email" autoComplete="off" autoCapitalize="none" required />
        <SelectField name="role" label="Role" defaultValue="catalog_editor">
          {ROLE_OPTIONS.map(([role, label]) => (
            <option key={role} value={role}>
              {label}
            </option>
          ))}
        </SelectField>
      </AdminForm>
    </div>
  );
}
