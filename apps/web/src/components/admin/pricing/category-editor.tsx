'use client';

import { FINISH_LABELS, options, PURITY_OPTIONS } from '../../../lib/pricing-labels';
import { rupeesText } from '../../../lib/rupees';
import type { CategoryDraft } from '../../../server/admin/categories';
import { AdminForm, CheckboxField, Field, SelectField } from '../admin-form';
import styles from '../admin.module.css';
import type { PricingFormState } from '../form-state';
import { LineEditor, type TemplateChoice } from './line-editor';
import { ReloadOffer, SaveStatus } from './save-status';
import { usePricingForm } from './use-pricing-form';

export type CategoryStart = CategoryDraft & { id: string; version: number };

/** Adds a category (no `initial`) or changes one. Nothing is filled in for a new one. */
export function CategoryEditor({
  action,
  initial,
  templates,
  reviewLink = false,
}: {
  action: (data: FormData) => Promise<PricingFormState>;
  initial?: CategoryStart;
  templates: TemplateChoice[];
  /** A saved change applies at once (the Owner's), so the prices it leaves out of date can be reviewed. */
  reviewLink?: boolean;
}) {
  const { state, pending, run, target } = usePricingForm(action, initial ?? null);
  return (
    <div className={styles.form}>
      <AdminForm state={state} pending={pending} onSubmit={run} submitLabel="Save category">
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
          hint="What you call this kind of silver. No two categories can share a name."
          defaultValue={initial?.name ?? ''}
          autoComplete="off"
        />
        <Field
          name="rate"
          label="Silver rate per gram (rupees)"
          hint="The price of one gram of this silver, before charges and GST."
          defaultValue={initial ? rupeesText(initial.ratePaisePerGram) : ''}
          inputMode="decimal"
          autoComplete="off"
        />
        <SelectField name="purity" label="Purity" hint="How much of the metal is silver." defaultValue={initial?.purity ?? ''}>
          <option value="">Choose…</option>
          {PURITY_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <CheckboxField
          name="purityVerified"
          label="Purity checked"
          hint="Tick only if this purity has been tested and you have proof."
          defaultChecked={initial?.purityVerified ?? false}
        />
        <SelectField name="finish" label="Finish" hint="How the surface of the silver is finished." defaultValue={initial?.finish ?? ''}>
          <option value="">Choose…</option>
          {options(FINISH_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <CheckboxField
          name="active"
          label="Active"
          hint="Untick to deactivate it. Nothing is deleted, and you can tick it again later."
          defaultChecked={initial?.active ?? true}
        />
        <LineEditor initial={initial?.lines ?? []} templates={templates} />
      </AdminForm>
      <SaveStatus state={state} pending={pending} reviewLink={reviewLink} />
    </div>
  );
}
