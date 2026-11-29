'use client';

import type { TemplateDraft } from '../../../server/admin/templates';
import { AdminForm, CheckboxField, Field } from '../admin-form';
import styles from '../admin.module.css';
import type { PricingFormState } from '../form-state';
import { LineEditor } from './line-editor';
import { ReloadOffer, SaveStatus } from './save-status';
import { usePricingForm } from './use-pricing-form';

export type TemplateStart = TemplateDraft & { id: string; version: number };

/** Adds a charge template (no `initial`) or changes one. */
export function TemplateEditor({
  action,
  initial,
}: {
  action: (data: FormData) => Promise<PricingFormState>;
  initial?: TemplateStart;
}) {
  const { state, pending, run, target } = usePricingForm(action, initial ?? null);
  return (
    <div className={styles.form}>
      <AdminForm state={state} pending={pending} onSubmit={run} submitLabel="Save template">
        {state.status === 'error' && state.reload ? <ReloadOffer /> : null}
        {target?.id ? (
          <>
            <input type="hidden" name="id" value={target.id} />
            <input type="hidden" name="expectedVersion" value={target.version} />
          </>
        ) : null}
        <Field
          name="name"
          label="Name"
          hint="A name to find this set of charges by. No two templates can share a name."
          defaultValue={initial?.name ?? ''}
          autoComplete="off"
        />
        <CheckboxField
          name="active"
          label="Active"
          hint="Untick to deactivate it, so it is no longer offered to categories. Nothing is deleted."
          defaultChecked={initial?.active ?? true}
        />
        <LineEditor initial={initial?.lines ?? []} />
      </AdminForm>
      <SaveStatus state={state} pending={pending} />
    </div>
  );
}
