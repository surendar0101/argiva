'use client';

import { Button } from '@argiva/ui';
import { readChargesForm } from '../../../lib/pricing-form';
import { rupeesText } from '../../../lib/rupees';
import { Field } from '../admin-form';
import styles from '../admin.module.css';
import { LineEditor } from '../pricing/line-editor';
import playground from './playground.module.css';
import { PracticeForm, useReadAgain } from './practice-form';
import { readPracticeCategory } from './practice-readers';
import type { PracticeCategory } from './practice-store';

/** The admin's own charge editor, read in the browser as it changes. */
function PracticeCharges({ initial }: { initial: PracticeCategory['lines'] }) {
  const readAgain = useReadAgain();
  return <LineEditor initial={initial} onEdit={readAgain} removedMessage="This is practice only." headingLevel="h4" />;
}

/** One practice silver category: its name, rate and charges. */
export function CategoryCard({
  category,
  removable,
  onChange,
  onRemove,
  onValidity,
}: {
  category: PracticeCategory;
  /** No practice piece uses it. */
  removable: boolean;
  onChange: (changes: Partial<PracticeCategory>) => void;
  onRemove: () => void;
  onValidity: (name: string, valid: boolean) => void;
}) {
  const heading = `heading-${category.id}`;
  return (
    <section className={styles.card} aria-labelledby={heading}>
      <h3 id={heading}>{category.name}</h3>
      <p className={styles.hint}>
        {category.id.startsWith('copy-')
          ? 'Copied from your categories into practice. Changes here do not reach the real one.'
          : 'Made-up sample: the name, rate and charges are made up for practice.'}
      </p>
      <PracticeForm
        name={`${category.id}-details`}
        label={`Name and rate of ${category.name}`}
        read={readPracticeCategory}
        onRead={(boxes) => onChange(boxes)}
        onValidity={onValidity}
      >
        <Field name="name" label="Category name" hint="What this kind of silver is called." defaultValue={category.name} autoComplete="off" />
        <Field
          name="rate"
          label="Silver rate per gram (rupees)"
          hint="The price of one gram, before charges and GST. Try changing it."
          defaultValue={category.ratePaisePerGram === undefined ? '' : rupeesText(category.ratePaisePerGram)}
          inputMode="decimal"
          autoComplete="off"
        />
      </PracticeForm>
      <PracticeForm
        name={`${category.id}-charges`}
        label={`Charges of ${category.name}`}
        read={readChargesForm}
        onRead={(lines) => onChange({ lines })}
        onValidity={onValidity}
      >
        <PracticeCharges initial={category.lines} />
      </PracticeForm>
      {removable ? (
        <div className={playground.start}>
          <Button variant="outline" onClick={onRemove}>
            Remove {category.name} from practice
          </Button>
        </div>
      ) : null}
    </section>
  );
}
