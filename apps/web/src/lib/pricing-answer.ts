/** Turns a pricing service's answer into what the form shows: which box, and whether to offer a reload. */
import type { BatchDecisionState, PricingFormState, PublishState } from './form-state';
import type { FormProblem } from './pricing-form';
import type { PricingRefusal, PricingRefusalReason, SaveResult } from '../server/admin/pricing-shared';

/** Only names of boxes that are on the form: a message for a box that is not there would be lost. */
const FIELDS: Partial<Record<PricingRefusalReason, string>> = {
  invalid_name: 'name',
  duplicate_name: 'name',
  invalid_rate: 'rate',
  invalid_purity: 'purity',
  invalid_finish: 'finish',
  invalid_status: 'active',
  invalid_rounding: 'step',
  invalid_gst: 'gstEnabled',
  invalid_gst_rate: 'gstRate',
  invalid_gst_number: 'gstNumber',
  gst_number_required: 'gstNumber',
  whatsapp_number_required: 'whatsappNumber',
  invalid_whatsapp_number: 'whatsappNumber',
};

/** The screen is out of step with what is saved. */
export const OUT_OF_STEP: ReadonlySet<PricingRefusalReason> = new Set([
  'stale',
  'not_found',
  'invalid_details',
  'already_decided',
  'superseded',
]);

export function refusalAnswer({ reason, message }: PricingRefusal): PricingFormState {
  const field = FIELDS[reason];
  return { status: 'error', message, ...(field ? { field } : {}), ...(OUT_OF_STEP.has(reason) ? { reload: true } : {}) };
}

/** A box that could not be read, before anything was sent to a service. */
export const unreadAnswer = ({ message, field, reload }: FormProblem): PricingFormState => ({
  status: 'error',
  message,
  ...(field ? { field } : {}),
  ...(reload ? { reload } : {}),
});

/** Said when saving the price in use took back a request that was still waiting. */
export const WITHDRAWN_MESSAGE =
  'The change that was waiting for approval has been withdrawn, because you saved this as it is now. Nothing needs approval.';

export function savedAnswer(result: Extract<SaveResult, { ok: true }>): PricingFormState {
  switch (result.status) {
    case 'applied':
      return { status: 'saved', message: 'Saved. The change applies now.', target: { id: result.id, version: result.version } };
    case 'requested':
      return {
        status: 'saved',
        message: 'Sent for approval. Nothing changes until the Owner approves it. It replaces any earlier request still waiting for the same item.',
      };
    case 'withdrawn':
      return {
        status: 'saved',
        message: WITHDRAWN_MESSAGE,
      };
  }
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** What publishing many prices says: how many were saved or sent, and each price left out with its reason. */
export function publishedAnswer({
  mode,
  done,
  skipped,
}: {
  mode: 'applied' | 'requested';
  done: number;
  skipped: { name: string; message: string }[];
}): Extract<PublishState, { status: 'done' }> {
  const left = skipped.length ? ` ${skipped.length} ${skipped.length === 1 ? 'was' : 'were'} left as ${skipped.length === 1 ? 'it was' : 'they were'}.` : '';
  const first = !done
    ? 'No prices were saved.'
    : mode === 'applied'
      ? `Saved ${plural(done, 'price', 'prices')}. They apply now.`
      : `Sent ${plural(done, 'price', 'prices')} for approval. Nothing changes until the Owner approves ${done === 1 ? 'it' : 'them'}.`;
  return { status: 'done', mode, done, skipped: skipped.map(({ name, message }) => ({ name, message })), message: `${first}${left}` };
}

/** What deciding several requests at once says. */
export function decidedTogetherAnswer(
  decision: 'approve' | 'reject',
  { done, skipped }: { done: number; skipped: { id: string; name: string; message: string }[] },
): Extract<BatchDecisionState, { status: 'done' }> {
  const verb = decision === 'approve' ? 'Approved' : 'Rejected';
  const count = skipped.length;
  const left = count ? ` ${count} could not be ${verb.toLowerCase()} and ${count === 1 ? 'was' : 'were'} left as ${count === 1 ? 'it was' : 'they were'}.` : '';
  return { status: 'done', done, skipped, message: `${verb} ${plural(done, 'request', 'requests')}.${left}` };
}
