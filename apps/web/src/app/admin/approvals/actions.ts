'use server';

import { revalidatePath } from 'next/cache';
import type { BatchDecisionState, BatchStepState, DecisionState } from '../../../components/admin/form-state';
import { decidedTogetherAnswer, OUT_OF_STEP } from '../../../lib/pricing-answer';
import { MAX_NOTE_LENGTH } from '../../../lib/pricing-limits';
import { decideRequest, decideRequests, type Decision } from '../../../server/admin/change-requests';
import { openAdminAction } from '../../../server/admin/open-admin';
import { decideBatch } from '../../../server/admin/price-batches';
import type { PricingRefusalReason } from '../../../server/admin/pricing-shared';

const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};

/** The stored values of the request fail today's checks. */
const NO_LONGER_VALID: ReadonlySet<PricingRefusalReason> = new Set([
  'invalid_name',
  'invalid_rate',
  'invalid_purity',
  'invalid_finish',
  'invalid_lines',
  'invalid_status',
]);

const NOTE_PROBLEM = `Keep the note to ${MAX_NOTE_LENGTH} characters of ordinary text.`;

/** The Owner approves or rejects a request. The service checks the role and the request again. */
export async function decideRequestAction(data: FormData): Promise<DecisionState> {
  const requestId = text(data, 'requestId');
  const gate = await openAdminAction('pricing.approve');
  if (!gate.allowed) return { status: 'error', requestId, message: gate.message };
  // Line breaks arrive as two characters; they count as one, as on screen.
  const note = text(data, 'note').replace(/\r\n/g, '\n');
  if (note.trim().length > MAX_NOTE_LENGTH) return { status: 'error', requestId, field: 'note', message: NOTE_PROBLEM };
  // The service refuses anything but "approve" and "reject".
  const result = await decideRequest(gate.viewer, requestId, text(data, 'decision') as Decision, note);
  if (!result.ok) {
    // Not redrawn here, so the note stays; the person chooses when to reload.
    const { reason } = result;
    const message =
      reason === 'duplicate_name'
        ? 'This name is already used by another item, so this cannot be approved. Reject it and ask for a different name.'
        : NO_LONGER_VALID.has(reason)
          ? 'These values are no longer accepted, so this can no longer be approved. Reject it and ask for the change again.'
          : result.message;
    return {
      status: 'error',
      requestId,
      message,
      ...(reason === 'invalid_note' ? { field: 'note' as const } : {}),
      ...(OUT_OF_STEP.has(reason) ? { reload: true } : {}),
    };
  }
  revalidatePath('/admin', 'layout');
  return {
    status: 'success',
    requestId,
    message: result.status === 'approved' ? 'Approved. The change applies now.' : 'Rejected. Nothing changed.',
  };
}

/** The Owner approves or rejects the requests ticked on the screen. Each is checked on its own. */
export async function decideRequestsAction(data: FormData): Promise<BatchDecisionState> {
  const gate = await openAdminAction('pricing.approve');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const note = text(data, 'note').replace(/\r\n/g, '\n');
  if (note.trim().length > MAX_NOTE_LENGTH) return { status: 'error', message: NOTE_PROBLEM };
  const decision = text(data, 'decision') as Decision;
  const ids = data.getAll('requestId').filter((id): id is string => typeof id === 'string');
  // The service refuses anything but "approve" and "reject", and an empty or too long list.
  const result = await decideRequests(gate.viewer, ids, decision, note);
  if (!result.ok) return { status: 'error', message: result.message, ...(OUT_OF_STEP.has(result.reason) ? { reload: true } : {}) };
  revalidatePath('/admin', 'layout');
  return decidedTogetherAnswer(decision === 'approve' ? 'approve' : 'reject', result);
}

/**
 * The Owner approves or rejects the requests of a batch they were shown (`id`), up to 200 a call; call again while any remain,
 * with a new `token` each time. The same token is only for retrying a call: it returns that call's
 * answer again and decides nothing more.
 */
export async function decideBatchAction(data: FormData): Promise<BatchStepState> {
  const gate = await openAdminAction('pricing.approve');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const note = text(data, 'note').replace(/\r\n/g, '\n');
  if (note.trim().length > MAX_NOTE_LENGTH) return { status: 'error', message: NOTE_PROBLEM };
  const decision = text(data, 'decision') as Decision;
  // The service refuses anything but "approve" and "reject", a bad batch and a bad token.
  const ids = data.getAll('id').filter((id): id is string => typeof id === 'string');
  const result = await decideBatch(gate.viewer, { token: text(data, 'token'), batchId: text(data, 'batchId'), ids, decision, note });
  if (!result.ok) return { status: 'error', message: result.message, ...(OUT_OF_STEP.has(result.reason) ? { reload: true } : {}) };
  revalidatePath('/admin', 'layout');
  const { done, decided, remaining, newer, skipped } = result;
  return { status: 'done', done, decided, remaining, newer, skipped };
}
