'use client';

import { AdminForm, Field, SelectField } from './admin-form';
import styles from './admin.module.css';
import type { PricingFormState } from './form-state';
import { ReloadOffer, SaveStatus } from './pricing/save-status';
import { usePricingForm } from './pricing/use-pricing-form';

export interface WhatsappSetting {
  enabled: boolean;
  /** As shown in the box; empty when none is saved. */
  number: string;
  version: number;
}

/**
 * Ask on WhatsApp: its own form, so saving it never touches rounding and GST. The real Settings
 * screen and the practice area use it, each with its own action.
 */
export function WhatsappForm({
  action,
  initial,
}: {
  action: (data: FormData) => Promise<PricingFormState>;
  initial: WhatsappSetting;
}) {
  const { state, pending, run, target } = usePricingForm(action, { version: initial.version });
  return (
    <div className={styles.form}>
      <h2>Ask on WhatsApp</h2>
      <AdminForm state={state} pending={pending} onSubmit={run} submitLabel="Save WhatsApp setting">
        {state.status === 'error' && state.reload ? <ReloadOffer /> : null}
        <input type="hidden" name="expectedVersion" value={target?.version ?? 0} />
        <SelectField
          name="whatsappEnabled"
          label="Show it in the shop"
          hint="Yes adds an Ask on WhatsApp link to product pages, the footer and the contact page."
          defaultValue={initial.enabled ? 'yes' : 'no'}
        >
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </SelectField>
        <Field
          name="whatsappNumber"
          label="WhatsApp number"
          hint="Customers see this number."
          defaultValue={initial.number}
          inputMode="tel"
          autoComplete="off"
        />
      </AdminForm>
      <SaveStatus state={state} pending={pending} />
    </div>
  );
}
