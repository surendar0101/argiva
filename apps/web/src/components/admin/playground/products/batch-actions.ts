/**
 * Deciding a practice Manager's batch, as the server does (server/admin/price-batches.ts): only the
 * requests the Owner was shown, the new rate first and nothing if it cannot be applied, at most 200 a
 * call, and only prices counted as done.
 */
import { can } from '@argiva/domain';
import { MAX_BATCH_LIST } from '../../../../lib/batch-limit';
import { formatRupees } from '../../../../lib/rupees';
import type { BatchStepState } from '../../form-state';
import { attempt, change, refused, stop } from './change';
import { applyRateRequest, decideOne, requestName } from './price-actions';
import type { Outcome, PracticeProducts, TryAs } from './types';

export interface BatchInput {
  batchId: string;
  ids: string[];
  decision: 'approve' | 'reject';
}
export type BatchStep = Omit<Extract<BatchStepState, { status: 'done' }>, 'status'>;

const MAX_PER_CALL = 200;

export function decideBatch(
  state: PracticeProducts,
  tryAs: TryAs,
  { batchId, ids, decision }: BatchInput,
): Outcome & { step?: BatchStep } {
  if (!can(tryAs, 'pricing.approve')) return refused('forbidden');
  if (decision !== 'approve' && decision !== 'reject') return refused('invalid_decision');
  if (!batchId) return refused('not_found');
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_BATCH_LIST) return refused('invalid_details');
  const asked = new Set(ids);
  let step: BatchStep | undefined;
  const outcome = change(state, tryAs, 'pricing.approve', (next) => {
    const rates = next.rateRequests.filter((one) => one.batchId === batchId);
    const prices = next.requests.filter((one) => one.batchId === batchId);
    if (!rates.length && !prices.length) stop('not_found');
    const seenRates = rates.filter((one) => asked.has(one.id));
    const seen = prices.filter((one) => asked.has(one.id));
    // What was shown has all been decided or replaced since.
    if (!seenRates.length && !seen.length) stop('already_decided');

    // Rates first: one that cannot be applied undoes the whole call.
    let handled = 0;
    for (const rate of seenRates) {
      if (decision === 'reject') next.rateRequests = next.rateRequests.filter((one) => one.id !== rate.id);
      else if (!applyRateRequest(next, rate)) {
        const category = next.silver.find((one) => one.id === rate.silverCategoryId);
        stop(
          'stale',
          `Nothing was approved. These prices use ${formatRupees(rate.ratePaisePerGram)} a gram for ${category?.name ?? 'a category that no longer exists'}, ` +
            `which cannot be applied${category ? `: the rate is now ${formatRupees(category.ratePaisePerGram)}` : ''}. Reject them and ask again.`,
        );
      }
      handled += 1;
    }

    const skipped: BatchStep['skipped'] = [];
    const decided: string[] = [];
    let reached = 0;
    for (const request of seen) {
      if (handled >= MAX_PER_CALL) break;
      reached += 1;
      const name = requestName(next, request.id);
      // A refusal undoes only this request.
      const trial = structuredClone(next);
      const result = attempt(() => decideOne(trial, request.id, decision, false));
      if (result.ok) {
        Object.assign(next, trial);
        handled += 1;
        decided.push(request.id);
      } else {
        skipped.push({ id: request.id, name, message: result.message });
      }
    }
    const newer = [...next.rateRequests, ...next.requests].filter((one) => one.batchId === batchId && !asked.has(one.id)).length;
    step = { done: decided.length, decided, remaining: seen.length - reached, newer, skipped };
  });
  return outcome.ok ? { ...outcome, step: step! } : outcome;
}
