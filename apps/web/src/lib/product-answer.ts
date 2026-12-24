/** Turns a product or list service's refusal into what its form shows. */
import type { PricingFormState } from './form-state';
import type { PricingRefusal, PricingRefusalReason } from '../server/admin/pricing-shared';
import { OUT_OF_STEP } from './pricing-answer';

/** Which box each reason is about. Only boxes that are on the form: elsewhere the message is lost. */
export type RefusalFields = Partial<Record<PricingRefusalReason, string>>;

export function refusedAt({ reason, message }: PricingRefusal, fields: RefusalFields = {}): PricingFormState {
  const field = fields[reason];
  return { status: 'error', message, ...(field ? { field } : {}), ...(OUT_OF_STEP.has(reason) ? { reload: true } : {}) };
}
