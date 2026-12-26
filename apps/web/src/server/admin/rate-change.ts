import { changeRequests, silverCategories, silverRateHistory, users } from '@argiva/db';
import { changeMode } from '@argiva/domain';
import { desc, eq } from 'drizzle-orm';
import { MAX_AMOUNT_PAISE } from '../../lib/pricing-limits';
import { formatRupees } from '../../lib/rupees';
import type { Viewer } from '../auth/guard';
import type { AuditTransaction } from './audit';
import { categoryKind } from './categories';
import { once } from './once';
import type { ProposedRates } from './price-target';
import {
  applyChange,
  checkCalculable,
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  Refused,
  refuse,
  requestChange,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingRefusal,
  type PricingResult,
} from './pricing-shared';

/**
 * Changing silver rates: the Owner saves them (`saveRates`, which changes no price); a Manager's are
 * proposed, prices are worked out at them, and they are asked for in one batch with those prices.
 */

/** A new rate, with the version of the silver category the person was looking at. */
export interface ProposedRate {
  silverCategoryId: string;
  expectedVersion: number;
  ratePaisePerGram: number;
}

/** A silver category that changed since the person looked: how it stands now, and who changed its rate. */
export interface RateClash {
  silverCategoryId: string;
  name: string;
  ratePaisePerGram: number;
  by: string;
  at: Date;
}

export type StaleRates = PricingRefusal & { reason: 'stale'; clashes: RateClash[] };

const MAX_RATES = 50;
const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const BATCH_DECIDED = 'These prices were already decided or replaced. Start again.';

/** The rates as sent, or why the whole call is refused. Left out, there are none. */
export function readProposed(input: unknown): ProposedRate[] | PricingRefusal {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > MAX_RATES) return refuse('invalid_details');
  const read: ProposedRate[] = [];
  for (const rate of input as unknown[]) {
    if (!rate || typeof rate !== 'object') return refuse('invalid_details');
    const { silverCategoryId, expectedVersion, ratePaisePerGram } = rate as Record<string, unknown>;
    if (!isId(silverCategoryId)) return refuse('not_found');
    if (!Number.isSafeInteger(expectedVersion)) return refuse('invalid_details');
    if (!Number.isSafeInteger(ratePaisePerGram) || (ratePaisePerGram as number) < 1 || (ratePaisePerGram as number) > MAX_AMOUNT_PAISE) {
      return refuse('invalid_rate');
    }
    const id = silverCategoryId.toLowerCase();
    if (read.some((other) => other.silverCategoryId === id)) return refuse('invalid_details');
    read.push({ silverCategoryId: id, expectedVersion: expectedVersion as number, ratePaisePerGram: ratePaisePerGram as number });
  }
  return read;
}

export interface CheckedRate {
  current: NonNullable<Awaited<ReturnType<typeof categoryKind.find>>>;
  ratePaisePerGram: number;
}

export const ratesOf = (checked: CheckedRate[]): ProposedRates =>
  new Map(checked.map(({ current, ratePaisePerGram }) => [current.id, ratePaisePerGram]));

async function clashOf(tx: AuditTransaction, id: string): Promise<RateClash> {
  const [category] = await tx.select().from(silverCategories).where(eq(silverCategories.id, id));
  const [last] = await tx
    .select({ at: silverRateHistory.changedAt, by: users.name })
    .from(silverRateHistory)
    .leftJoin(users, eq(users.id, silverRateHistory.changedBy))
    .where(eq(silverRateHistory.categoryId, id))
    .orderBy(desc(silverRateHistory.changedAt))
    .limit(1);
  return {
    silverCategoryId: id,
    name: category!.name,
    ratePaisePerGram: category!.ratePaisePerGram,
    by: last?.by ?? 'someone',
    at: last?.at ?? category!.updatedAt,
  };
}

/**
 * Each proposed rate with its category as it is now. Stops if any category changed since the person
 * looked, naming every one. The caller holds the pricing lock.
 */
export async function checkRates(tx: AuditTransaction, proposed: ProposedRate[]): Promise<CheckedRate[]> {
  const checked: CheckedRate[] = [];
  const clashes: RateClash[] = [];
  for (const { silverCategoryId, expectedVersion, ratePaisePerGram } of proposed) {
    const current = await categoryKind.find(tx, silverCategoryId);
    if (!current) stop('not_found');
    if (current.version !== expectedVersion) {
      clashes.push(await clashOf(tx, current.id));
      continue;
    }
    const uncalculable = checkCalculable(current.values.lines, ratePaisePerGram);
    if (uncalculable) throw new Refused(uncalculable);
    checked.push({ current, ratePaisePerGram });
  }
  const [first] = clashes;
  if (first) {
    const message = `The rate for ${first.name} changed to ${formatRupees(first.ratePaisePerGram)} at ${TIME.format(first.at)} (${first.by}). Look again.`;
    const refusal: StaleRates = { ...refuse('stale', message), reason: 'stale', clashes };
    throw new Refused(refusal);
  }
  return checked;
}

/**
 * Asks for the rates of a Manager's batch, once: a later chunk of the same batch finds them already
 * asked for. Refused if the batch is somebody else's, or its rate is no longer waiting.
 */
export async function addRateRequests(tx: AuditTransaction, checked: CheckedRate[], batchId: string, actorId: string): Promise<void> {
  const batch = await tx.select().from(changeRequests).where(eq(changeRequests.batchId, batchId));
  if (batch.some((request) => request.requestedBy !== actorId)) stop('invalid_details');
  for (const { current, ratePaisePerGram } of checked) {
    const asked = batch.find((request) => request.targetType === 'silver_category' && request.targetId === current.id);
    if (asked) {
      if (asked.status !== 'pending') stop('stale', BATCH_DECIDED);
      // One batch has one rate for a category.
      if (asked.after.ratePaisePerGram !== ratePaisePerGram) stop('invalid_details');
    } else if (ratePaisePerGram !== current.values.ratePaisePerGram) {
      await requestChange(tx, categoryKind, current, { ...current.values, ratePaisePerGram }, actorId, batchId);
    }
  }
}

/**
 * The Owner saves several rates at once, all or none. No price changes. A rate the same as the saved
 * one is left alone and not counted.
 */
export async function saveRates(
  viewer: Viewer,
  input: { token: string; rates: ProposedRate[] },
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ saved: number }> | StaleRates> {
  type Saved = { ok: true; saved: number };
  if (!mayAttempt(viewer, 'pricing.edit')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const rates = readProposed(input.rates);
  if ('ok' in rates) return rates;
  if (!rates.length) return refuse('invalid_details');

  return inTransaction<PricingResult<{ saved: number }>>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'pricing.edit');
    if (changeMode(actor.role) !== 'apply') stop('forbidden');
    await takePricingLock(tx);
    return once<Saved>(tx, { token: input.token, userId: actor.id, action: 'rates.save' }, async () => {
      let saved = 0;
      for (const { current, ratePaisePerGram } of await checkRates(tx, rates)) {
        if (ratePaisePerGram === current.values.ratePaisePerGram) continue;
        await applyChange(tx, categoryKind, current, { ...current.values, ratePaisePerGram }, actor.id);
        saved += 1;
      }
      return { ok: true, saved };
    });
  });
}
