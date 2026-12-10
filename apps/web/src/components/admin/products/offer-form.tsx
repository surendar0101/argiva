'use client';

import type { Offer } from '@argiva/domain';
import { percentText, rupeesText } from '../../../lib/rupees';
import { Field } from '../admin-form';
import { StepForm, type FormAction } from './step-form';

/** Sets (Owner) or asks for (Manager) the offer on a whole product, a size or a piece. */
export function OfferForm({
  action,
  target,
  manager,
  current,
}: {
  action: FormAction;
  target: { type: 'product' | 'size' | 'piece'; id: string; name: string; version: number };
  manager: boolean;
  /** The offer in use, to start from; null when there is none. */
  current: Offer | null;
}) {
  const { type, id, name, version } = target;
  const product = type === 'product';
  const value = product
    ? current?.percentBasisPoints === undefined
      ? ''
      : percentText(current.percentBasisPoints)
    : current?.priceBeforeGstPaise === undefined
      ? ''
      : rupeesText(current.priceBeforeGstPaise);
  return (
    <StepForm action={action} submitLabel={manager ? `Send offer for ${name} for approval` : `Save offer for ${name}`}>
      <input type="hidden" name="targetType" value={type} />
      <input type="hidden" name="targetId" value={id} />
      <input type="hidden" name="expectedVersion" value={version} />
      <Field
        key={`value-${version}`}
        name="value"
        label={product ? `Percentage off every size and piece of ${name}` : `Offer price of ${name} in rupees, before GST`}
        hint={
          product
            ? 'For example 10 for 10% off. A size or piece with an offer of its own keeps that one.'
            : 'It must be lower than the normal price. GST, if switched on, is added to it.'
        }
        inputMode="decimal"
        autoComplete="off"
        defaultValue={value}
      />
      <Field
        key={`starts-${version}`}
        name="startsOn"
        type="date"
        label={`Offer on ${name} starts on (optional)`}
        hint="A whole day, in India time. Leave empty to start at once."
        defaultValue={current?.startsOn ?? ''}
      />
      <Field
        key={`ends-${version}`}
        name="endsOn"
        type="date"
        label={`Offer on ${name} ends on (optional)`}
        hint="The last day it runs. Leave empty to run until you remove it."
        defaultValue={current?.endsOn ?? ''}
      />
    </StepForm>
  );
}
