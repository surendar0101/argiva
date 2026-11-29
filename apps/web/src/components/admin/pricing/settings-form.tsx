'use client';

import { options, ROUNDING_MODE_LABELS, ROUNDING_STEPS } from '../../../lib/pricing-labels';
import { formatRupees, percentText } from '../../../lib/rupees';
import type { CurrentPricingSettings } from '../../../server/admin/settings';
import { AdminForm, CheckboxField, Field, SelectField } from '../admin-form';
import styles from '../admin.module.css';
import type { PricingFormState } from '../form-state';
import { ReloadOffer, SaveStatus } from './save-status';
import { usePricingForm } from './use-pricing-form';

export function SettingsForm({
  action,
  initial,
}: {
  action: (data: FormData) => Promise<PricingFormState>;
  initial: CurrentPricingSettings;
}) {
  const { state, pending, run, target } = usePricingForm(action, { version: initial.version });
  return (
    <div className={styles.form}>
      <AdminForm state={state} pending={pending} onSubmit={run} submitLabel="Save settings">
        {state.status === 'error' && state.reload ? <ReloadOffer /> : null}
        <input type="hidden" name="expectedVersion" value={target?.version ?? 0} />
        <h2>Rounding</h2>
        <SelectField
          name="step"
          label="Round prices to a step of"
          hint="Suggested prices become a multiple of this amount."
          defaultValue={String(initial.rounding.stepPaise)}
        >
          {ROUNDING_STEPS.map((paise) => (
            <option key={paise} value={paise}>
              {formatRupees(paise)}
            </option>
          ))}
        </SelectField>
        <SelectField name="mode" label="Which way to round" hint="What happens to an amount between two steps." defaultValue={initial.rounding.mode}>
          {options(ROUNDING_MODE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <h2>GST</h2>
        <div className={styles.notice}>
          <p>
            With GST on, GST is added after the price, and your rounding then applies to the total (price plus GST). It
            applies to prices you type as well as suggested ones.
          </p>
          <p>
            With a large step, the final amount can be well away from price plus GST. Rounding to the nearest step can
            even make it less than the price before GST. Rounding up never goes below price plus GST, but can add
            almost a whole step.
          </p>
        </div>
        <CheckboxField
          name="gstEnabled"
          label="Charge GST"
          hint="Tick only once the business is registered for GST."
          defaultChecked={initial.gst.enabled}
        />
        <Field
          name="gstRate"
          label="GST rate (%)"
          hint="The percentage added when GST is on. Confirm the rate with your accountant."
          defaultValue={percentText(initial.gst.rateBasisPoints)}
          inputMode="decimal"
          autoComplete="off"
        />
        <Field
          name="gstNumber"
          label="GST number"
          hint="Your GST registration number. It is needed to switch GST on."
          defaultValue={initial.gstNumber ?? ''}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
      </AdminForm>
      <SaveStatus state={state} pending={pending} />
    </div>
  );
}
