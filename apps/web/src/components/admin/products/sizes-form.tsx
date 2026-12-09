'use client';

import { sizeName } from '../../../lib/product-labels';
import { weightText } from '../../../lib/rupees';
import type { SizeListView } from '../../../server/admin/lists';
import type { ProductSizeView, ProductView } from '../../../server/admin/product-reads';
import { CheckboxField, Field } from '../admin-form';
import styles from '../admin.module.css';
import { StepForm, type FormAction } from './step-form';

/** Which sizes the product comes in, with a weight for each where the calculator needs one. */
export function SizesForm({
  action,
  product,
  list,
  keepPriced = false,
}: {
  action: FormAction;
  product: ProductView;
  list: SizeListView | null;
  /** A priced size is shown as it is: this person may not remove it or change its weight. */
  keepPriced?: boolean;
}) {
  const takesWeights = product.method === 'calculator' && product.tracking === 'count';
  const saved = new Map(product.sizes.map((size) => [size.sizeValueId, size]));
  const offered = list
    ? list.values.filter((value) => !value.retired || saved.has(value.id)).map((value) => ({ key: value.id, valueId: value.id, ...value }))
    : [{ key: 'one', valueId: null, label: null, retired: false }];
  // The boxes start again when what is saved changes; the message about the save stays.
  const signature = product.sizes.map((size) => `${size.sizeValueId}:${size.weightCentigrams}`).join();

  return (
    <StepForm action={action} submitLabel="Save sizes">
      <input type="hidden" name="productId" value={product.id} />
      <input type="hidden" name="expectedVersion" value={product.version} />
      {takesWeights ? <input type="hidden" name="takesWeights" value="yes" /> : null}
      <div key={signature} className={styles.form}>
        {offered.map(({ key, valueId, label, retired }) => {
          const size = saved.get(valueId);
          const name = sizeName(label);
          const weight = size?.weightCentigrams != null ? weightText(size.weightCentigrams) : '';
          if (keepPriced && size?.price) {
            return (
              <fieldset key={key} className={styles.line}>
                <legend>{name}</legend>
                <input type="hidden" name={`label-${key}`} value={name} />
                <input type="hidden" name={`size-${key}`} value="yes" />
                {takesWeights ? <input type="hidden" name={`weight-${key}`} value={weight} /> : null}
                <p>
                  {name} has a saved price{takesWeights && weight ? ` and weighs ${weight} g` : ''}. Only the Owner can remove it
                  {takesWeights ? ' or change its weight' : ''}. Ask the Owner to make this change.
                </p>
              </fieldset>
            );
          }
          return (
            <fieldset key={key} className={styles.line}>
              <legend>{name}</legend>
              <input type="hidden" name={`label-${key}`} value={name} />
              <CheckboxField
                name={`size-${key}`}
                label={name}
                hint={retired ? 'A retired size, kept because this product has it.' : 'Tick if you make this product in this size.'}
                defaultChecked={size !== undefined || (!list && product.sizes.length === 0)}
              />
              {takesWeights ? (
                <Field
                  name={`weight-${key}`}
                  label={`Weight of ${name} (grams)`}
                  hint="Use a dot for grams, for example 24.1. Changing it removes this size’s saved price."
                  defaultValue={weight}
                  inputMode="decimal"
                  autoComplete="off"
                />
              ) : null}
            </fieldset>
          );
        })}
      </div>
    </StepForm>
  );
}

/** How many of one size there are to sell online. */
export function QuantityForm({ action, size }: { action: FormAction; size: ProductSizeView }) {
  const name = sizeName(size.label);
  return (
    <StepForm action={action} submitLabel={`Save quantity of ${name}`}>
      <input type="hidden" name="sizeId" value={size.id} />
      <input type="hidden" name="expectedVersion" value={size.version} />
      {/* A newer saved quantity replaces what is in the box. */}
      <Field
        key={size.version}
        name="quantity"
        label={`Quantity of ${name}`}
        hint="How many you can sell online now. The shop counter’s stock is separate."
        defaultValue={size.quantity}
        inputMode="numeric"
        autoComplete="off"
      />
    </StepForm>
  );
}
