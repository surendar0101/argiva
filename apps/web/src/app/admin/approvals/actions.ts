'use server';

import { revalidatePath } from 'next/cache';
import type { DecisionState } from '../../../components/admin/form-state';
import { OUT_OF_STEP } from '../../../lib/pricing-answer';
import { MAX_NOTE_LENGTH } from '../../../lib/pricing-limits';
import { decideRequest, type Decision } from '../../../server/admin/change-requests';
import { openAdminAction } from '../../../server/admin/open-admin';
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
