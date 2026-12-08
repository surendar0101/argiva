'use client';

import { Field } from '../admin-form';
import { StepForm, type FormAction } from './step-form';

/** Sets (Owner) or asks for (Manager) the price of one size or piece. */
export function PriceForm({
  action,
  target,
  calculator,
  manager,
}: {
  action: FormAction;
  target: { type: 'size' | 'piece'; id: string; name: string; priceVersion: number };
  calculator: boolean;
  manager: boolean;
}) {
  const { type, id, name, priceVersion } = target;
  return (
    <StepForm action={action} submitLabel={manager ? `Send price for ${name} for approval` : `Save price for ${name}`}>
      <input type="hidden" name="targetType" value={type} />
      <input type="hidden" name="targetId" value={id} />
      <input type="hidden" name="expectedVersion" value={priceVersion} />
      {calculator ? null : <input type="hidden" name="priceRequired" value="yes" />}
      <Field
        key={priceVersion}
        name="price"
        label={`Price of ${name} in rupees, before GST`}
        hint={
          calculator
            ? 'Leave empty to take the suggested price, or type your own. GST, if switched on, is added to it.'
            : 'For example 1200 or 1,200.50. GST, if switched on, is added to it.'
        }
        inputMode="decimal"
        autoComplete="off"
      />
    </StepForm>
  );
}
