'use client';

/** The practice silver rate, charges, rounding and GST. Only the Owner changes them. */
import { can } from '@argiva/domain';
import { options, ROUNDING_MODE_LABELS, ROUNDING_STEPS } from '../../../../lib/pricing-labels';
import { formatRupees, percentText } from '../../../../lib/rupees';
import { AdminForm, CheckboxField, Field, SelectField } from '../../admin-form';
import styles from '../../admin.module.css';
import { CategoryEditor } from '../../pricing/category-editor';
import { SaveStatus } from '../../pricing/save-status';
import { WhatsappForm } from '../../whatsapp-form';
import { useAdminAction } from '../../use-admin-action';
import own from '../playground.module.css';
import type { PracticeAnswers } from './practice-answers';
import type { PracticeProducts, TryAs } from './types';
import { practiceChoices } from './views';

function RoundingForm({ state, answers }: { state: PracticeProducts; answers: PracticeAnswers }) {
  const { state: answer, pending, run } = useAdminAction(answers.saveSettings);
  return (
    <div className={styles.form}>
      <AdminForm state={answer} pending={pending} onSubmit={run} submitLabel="Save rounding and GST">
        <SelectField name="step" label="Round prices to a step of" hint="Suggested prices become a multiple of this amount." defaultValue={String(state.rounding.stepPaise)}>
          {ROUNDING_STEPS.map((paise) => (
            <option key={paise} value={paise}>
              {formatRupees(paise)}
            </option>
          ))}
        </SelectField>
        <SelectField name="mode" label="Which way to round" hint="What happens to an amount between two steps." defaultValue={state.rounding.mode}>
          {options(ROUNDING_MODE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <CheckboxField name="gstEnabled" label="Add GST (practice)" hint="It does not switch GST on for the shop." defaultChecked={state.gst.enabled} />
        <Field
          name="gstRate"
          label="GST rate (%)"
          hint="3% is an example. Confirm the real rate with your accountant."
          defaultValue={percentText(state.gst.rateBasisPoints)}
          inputMode="decimal"
          autoComplete="off"
        />
        <p className={styles.hint}>
          Practice does not ask for or check a GST number. The real Settings screen needs one before GST can be switched on.
        </p>
      </AdminForm>
      <SaveStatus state={answer} pending={pending} />
    </div>
  );
}

export function ValuesView({ state, tryAs, answers, said }: { state: PracticeProducts; tryAs: TryAs; answers: PracticeAnswers; said: string }) {
  const silver = practiceChoices(state).silver;
  if (!can(tryAs, 'settings.edit')) {
    return (
      <>
        <p>Only the Owner changes the silver rate, charges, rounding and GST in practice. Choose Owner under “Try as” to try it.</p>
        <ul className={styles.charges}>
          {silver.map((one) => (
            <li key={one.id}>
              {one.name}: {formatRupees(one.ratePaisePerGram)} per gram
            </li>
          ))}
        </ul>
      </>
    );
  }
  return (
    <>
      <p>
        Change a rate here to see a waiting price go out of date, and saved prices stay as they are. These are separate from the rates on the first tab.
      </p>
      <h3>Silver categories</h3>
      <p className={said ? styles.success : styles.quiet} role="status">
        {said}
      </p>
      {silver.map((one) => (
        <details key={one.id} className={own.details}>
          <summary>Change “{one.name}”</summary>
          <CategoryEditor action={answers.saveSilver} initial={one} templates={[]} />
        </details>
      ))}
      {/* Emptied and closed once a category has been added. */}
      <details key={silver.length} className={own.details}>
        <summary>Add a practice silver category</summary>
        <CategoryEditor action={answers.saveSilver} templates={[]} />
      </details>
      <h3>Rounding and GST</h3>
      <RoundingForm state={state} answers={answers} />
      <WhatsappForm
        action={answers.saveWhatsapp}
        initial={{ enabled: state.whatsapp.enabled, number: state.whatsapp.number ? `+${state.whatsapp.number}` : '', version: 0 }}
      />
    </>
  );
}
