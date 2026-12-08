'use client';

import type { ChargeLine, ChargeOverride } from '@argiva/pricing';
import { useState } from 'react';
import { describeValue } from '../../../lib/change-view';
import { percentText, rupeesText } from '../../../lib/rupees';
import { Field, SelectField } from '../admin-form';
import styles from '../admin.module.css';
import { LineEditor } from '../pricing/line-editor';
import { StepForm, type FormAction } from './step-form';

const VALUE_LABELS = { fixed: 'Amount (rupees)', per_gram: 'Rupees per gram', percent: 'Percentage' } as const;

function ChargeChoice({ line, override, subject }: { line: ChargeLine; override: ChargeOverride | undefined; subject: string }) {
  const start = override?.kind === 'change' ? 'change' : override?.kind === 'remove' ? 'remove' : 'keep';
  const [mode, setMode] = useState<string>(start);
  const value = override?.kind === 'change' ? override.value : line.value;
  return (
    <fieldset className={styles.line}>
      <legend>{line.name}</legend>
      <input type="hidden" name="baseId" value={line.id} />
      <input type="hidden" name={`basis-${line.id}`} value={line.basis} />
      <input type="hidden" name={`name-${line.id}`} value={line.name} />
      <p>Usually {describeValue(line)}.</p>
      <SelectField
        name={`mode-${line.id}`}
        label={`For this ${subject}`}
        hint="Keep the usual charge, change its amount or leave it out."
        value={mode}
        onChange={(event) => setMode(event.target.value)}
      >
        <option value="keep">Keep as usual</option>
        <option value="change">Change the amount</option>
        <option value="remove">Leave it out</option>
      </SelectField>
      {mode === 'change' ? (
        <Field
          name={`value-${line.id}`}
          label={VALUE_LABELS[line.basis]}
          hint={`The amount to use for this ${subject} instead.`}
          defaultValue={line.basis === 'percent' ? percentText(value) : rupeesText(value)}
          inputMode="decimal"
          autoComplete="off"
        />
      ) : null}
    </fieldset>
  );
}

/** Charge changes for a product or for one piece: change or leave out a usual charge, or add one. */
export function ChargesForm({
  action,
  hidden,
  base,
  overrides,
  submitLabel,
  subject = 'product',
}: {
  action: FormAction;
  /** Which product or piece, and the version on screen. */
  hidden: Record<string, string | number>;
  /** The usual charges these changes are made to. */
  base: ChargeLine[];
  overrides: ChargeOverride[];
  submitLabel: string;
  subject?: 'product' | 'piece';
}) {
  const own = new Map(overrides.flatMap((item) => (item.kind === 'add' ? [] : [[item.id, item] as const])));
  const added = overrides.flatMap((item) => (item.kind === 'add' ? [item.line] : []));
  const signature = JSON.stringify([base, overrides]);
  return (
    <StepForm action={action} submitLabel={submitLabel}>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div key={signature} className={styles.form}>
        {base.map((line) => (
          <ChargeChoice key={line.id} line={line} override={own.get(line.id)} subject={subject} />
        ))}
        {base.length === 0 ? <p>There are no usual charges.</p> : null}
        <LineEditor initial={added} heading={`Extra charges for this ${subject}`} headingLevel="h4" />
      </div>
    </StepForm>
  );
}
