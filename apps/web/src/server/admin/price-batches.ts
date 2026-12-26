import { changeRequests } from '@argiva/db';
import { asc, eq, sql } from 'drizzle-orm';
import { formatRupees } from '../../lib/rupees';
import type { Viewer } from '../auth/guard';
import type { AuditTransaction } from './audit';
import { categoryKind } from './categories';
import { checkNote, decideOne, forOneProduct, requestName, type Decision } from './change-requests';
import { once } from './once';
import {
  auditSuperseded,
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  Refused,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';

/**
 * Deciding a Manager's batch: the prices sent together, with the new silver rate they were worked out
 * at. The rate is applied first, and if it cannot be, nothing of the batch is approved, so no price is
 * ever approved at a rate nobody saw.
 */

const MAX_PER_CALL = 200;

type Skipped = { id: string; name: string; message: string };
type Request = typeof changeRequests.$inferSelect;
type Decided = { ok: true; done: number; remaining: number; skipped: Skipped[] };

/**
 * The Owner approves or rejects a batch, at most 200 requests a call, rates first. A price that can no
 * longer be approved is named in `skipped` and stays waiting; it does not count towards the 200, so
 * calling again while `remaining` is above 0 always moves on. `done` is what this call decided, and
 * `remaining` what it did not reach.
 *
 * Each step needs a new token. The same token is only for retrying that step (say the answer was
 * lost): it returns the first answer and decides nothing more.
 */
export async function decideBatch(
  viewer: Viewer,
  input: { token: string; batchId: string; decision: Decision; note?: string | undefined },
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ done: number; remaining: number; skipped: Skipped[] }>> {
  if (!mayAttempt(viewer, 'pricing.approve')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const { token, decision } = input;
  if (!isId(input.batchId)) return refuse('not_found');
  const batchId = input.batchId.toLowerCase();
  if (decision !== 'approve' && decision !== 'reject') return refuse('invalid_decision');
  const checked = checkNote(input.note);
  if (!checked) return refuse('invalid_note');

  return inTransaction<PricingResult<{ done: number; remaining: number; skipped: Skipped[] }>>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'pricing.approve');
    await takePricingLock(tx);
    // The token answers only for this decision on this batch.
    return once<Decided>(tx, { token, userId: actor.id, action: `batch.${decision}.${batchId}` }, async () => {
      const batch = await tx
        .select()
        .from(changeRequests)
        .where(eq(changeRequests.batchId, batchId))
        .orderBy(asc(changeRequests.createdAt), asc(changeRequests.id));
      if (!batch.length) stop('not_found');
      const rates = batch.filter((request) => request.targetType === 'silver_category');
      const prices = batch.filter((request) => request.targetType !== 'silver_category' && request.status === 'pending');
      if (!prices.length && !rates.some((request) => request.status === 'pending')) stop('already_decided');
      const at = (deps.now ?? (() => new Date()))();
      // As `decideRequests`: a batch with a new rate, or for several products, is not marked on them.
      const touches = !rates.length && (await forOneProduct(tx, batch.map((request) => request.id)));
      const decideIt = (within: AuditTransaction, id: string) =>
        decideOne(within, actor.id, id, decision, checked.note, at, touches, false);

      // Rates first, and outside any savepoint: one that is refused undoes the whole call.
      let done = 0;
      for (const rate of rates) {
        if (decision === 'approve') {
          if (await applyRate(tx, rate, actor.id, decideIt)) done += 1;
        } else if (rate.status === 'pending') {
          await decideIt(tx, rate.id);
          done += 1;
        }
      }

      const skipped: Skipped[] = [];
      let reached = 0;
      for (const request of prices) {
        if (done >= MAX_PER_CALL) break;
        reached += 1;
        const name = await requestName(tx, request);
        try {
          // A refusal undoes only this request.
          await tx.transaction((savepoint) => decideIt(savepoint, request.id));
          done += 1;
        } catch (error) {
          if (!(error instanceof Refused)) throw error;
          skipped.push({ id: request.id, name, message: error.refusal.message });
        }
      }
      return { ok: true, done, remaining: prices.length - reached, skipped };
    });
  });
}

/**
 * Puts the rate a batch asked for in place, and says whether this call approved it. Stops everything,
 * naming the rate, unless the saved rate is then the one the prices were worked out at.
 */
async function applyRate(
  tx: AuditTransaction,
  request: Request,
  actorId: string,
  decideIt: (tx: AuditTransaction, id: string) => Promise<unknown>,
): Promise<boolean> {
  // Approved in an earlier call. Prices are judged against the saved rate one by one.
  if (request.status === 'approved') return false;
  const category = await categoryKind.find(tx, request.targetId!);
  if (!category) stop('not_found');
  const { ratePaisePerGram: asked } = request.after as { ratePaisePerGram: number };
  const { name, ratePaisePerGram: saved } = category.values;
  const refusal = `Nothing was approved. These prices use ${formatRupees(asked)} a gram for ${name}`;
  // The same rate as before, at a later version: something else of the category was changed.
  const changedOtherwise =
    saved === (request.before as { ratePaisePerGram: number }).ratePaisePerGram && category.version !== request.baseVersion;
  const since = changedOtherwise ? 'but the category was changed since' : null;
  if (saved === asked) {
    // Somebody has saved this very rate since, so there is nothing left to ask for.
    if (request.status === 'pending') {
      await tx.update(changeRequests).set({ status: 'superseded', decidedAt: sql`now()` }).where(eq(changeRequests.id, request.id));
      await auditSuperseded(tx, [request.id], actorId, { replacedBy: null, targetType: request.targetType, itemId: category.id });
    }
    return false;
  }
  if (request.status !== 'pending') {
    stop('stale', `${refusal}, ${since ?? `but that rate is no longer waiting and the rate is now ${formatRupees(saved)}`}. Reject them and ask again.`);
  }
  try {
    await decideIt(tx, request.id);
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    stop(error.refusal.reason, `${refusal}${since ? `, ${since}` : `, which cannot be applied: the rate is now ${formatRupees(saved)}`}. Reject them and ask again.`);
  }
  return true;
}
