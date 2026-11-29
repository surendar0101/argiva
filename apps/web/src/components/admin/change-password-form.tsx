'use client';

import { AdminForm, Field } from './admin-form';
import type { FormState } from './form-state';
import { useAdminAction } from './use-admin-action';

export function ChangePasswordForm({ action }: { action: (data: FormData) => Promise<FormState> }) {
  const { state, pending, run } = useAdminAction(action);
  return (
    <AdminForm state={state} pending={pending} onSubmit={run} submitLabel="Save new password">
      <Field name="currentPassword" label="Temporary password" type="password" autoComplete="current-password" required />
      <Field name="newPassword" label="New password" hint="At least 12 characters." type="password" autoComplete="new-password" required />
      <Field name="confirmPassword" label="New password again" type="password" autoComplete="new-password" required />
    </AdminForm>
  );
}
