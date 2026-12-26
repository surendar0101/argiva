import { changeRequests, silverCategories, silverRateHistory, users } from '@argiva/db';
import { changeMode } from '@argiva/domain';
import { and, desc, eq, sql } from 'drizzle-orm';
import { MAX_AMOUNT_PAISE } from '../../lib/pricing-limits';
import { BATCH_DECIDED, OTHER_RATE_WAITING } from '../../lib/refusal-messages';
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

/**
 * A silver category that changed since the person looked, as it stands now. With `rateChanged`, the
 * last save changed its rate, and `by` and `at` say who and when; else something else was changed, at
 * `at`, and `by` is not known.
 */
export interface RateClash {
  silverCategoryId: string;
  name: string;
  ratePaisePerGram: number;
  by: string;
  at: Date;
  rateChanged: boolean;
}

export type StaleRates = PricingRefusal & { reason: 'stale'; clashes: RateClash[] };

const MAX_RATES = 50;
const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
/** "at 10:41", with the day first when that was not today. */
const whenWas = (at: Date) => `${DAY.format(at) === DAY.format(new Date()) ? '' : `on ${DAY.format(at)} `}at ${TIME.format(at)}`;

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
  // A rate save writes both times with `now()` in one transaction; any other save moves only the category's.
  const rateChanged = last?.at.getTime() === category!.updatedAt.getTime();
  return {
    silverCategoryId: id,
    name: category!.name,
    ratePaisePerGram: category!.ratePaisePerGram,
    by: (rateChanged && last?.by) || 'someone',
    at: category!.updatedAt,
    rateChanged,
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
    const message = first.rateChanged
      ? `The rate for ${first.name} changed to ${formatRupees(first.ratePaisePerGram)} ${whenWas(first.at)} (${first.by}). Look again.`
      : `${first.name} was changed. Look again.`;
    const refusal: StaleRates = { ...refuse('stale', message), reason: 'stale', clashes };
    throw new Refused(refusal);
  }
  return checked;
}

/**
 * Checks a chunk against what its batch already asked for, and gives the rates still to ask for. The
 * chunk may carry more or fewer silver types than the batch, but must share one, with the same rate
 * for every type they share. Refused if the batch is somebody else's, or a rate it asked for is no
 * longer waiting or can no longer be approved.
 */
export async function checkBatch(tx: AuditTransaction, checked: CheckedRate[], batchId: string, actorId: string): Promise<CheckedRate[]> {
  const batch = await tx
    .select({
      requestedBy: changeRequests.requestedBy,
      targetType: changeRequests.targetType,
      targetId: changeRequests.targetId,
      status: changeRequests.status,
      baseVersion: changeRequests.baseVersion,
      /** Only a rate request has one. */
      ratePaisePerGram: sql<number | null>`(${changeRequests.after} ->> 'ratePaisePerGram')::int`,
    })
    .from(changeRequests)
    .where(eq(changeRequests.batchId, batchId));
  if (batch.some((request) => request.requestedBy !== actorId)) stop('invalid_details');
  const asked = batch.filter((request) => request.targetType === 'silver_category');
  if (asked.some((request) => request.status !== 'pending')) stop('stale', BATCH_DECIDED);
  let shared = false;
  for (const request of asked) {
    const sent = checked.find(({ current }) => current.id === request.targetId);
    // One batch has one rate for a category. `stale`, so that the screen starts a new batch.
    if (sent && sent.ratePaisePerGram !== request.ratePaisePerGram) stop('stale', OTHER_RATE_WAITING);
    shared ||= sent !== undefined;
    // Asked of an older version of the category, so it can no longer be approved: nothing may join it.
    const current = sent?.current ?? (await categoryKind.find(tx, request.targetId!));
    if (current?.version !== request.baseVersion) stop('stale', BATCH_DECIDED);
  }
  if (asked.length && !shared) stop('invalid_details');
  return checked.filter(
    ({ current, ratePaisePerGram }) =>
      ratePaisePerGram !== current.values.ratePaisePerGram && !asked.some((request) => request.targetId === current.id),
  );
}

/**
 * The new rates waiting for the Owner that can still be applied, in paise a gram by silver category id,
 * for the first step of a rate change.
 */
export async function listWaitingRates(
  viewer: Viewer,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ waiting: Record<string, number> }>> {
  if (!mayAttempt(viewer, 'products.price')) return refuse('forbidden');
  return inTransaction<PricingResult<{ waiting: Record<string, number> }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.price');
    const rows = await tx
      .select({ id: silverCategories.id, rate: silverCategories.ratePaisePerGram, asked: sql<number>`(${changeRequests.after} ->> 'ratePaisePerGram')::int` })
      .from(changeRequests)
      .innerJoin(silverCategories, eq(silverCategories.id, changeRequests.targetId))
      .where(
        and(
          eq(changeRequests.targetType, 'silver_category'),
          eq(changeRequests.status, 'pending'),
          eq(changeRequests.baseVersion, silverCategories.version),
        ),
      );
    return { ok: true, waiting: Object.fromEntries(rows.filter((row) => row.asked !== row.rate).map((row) => [row.id, row.asked])) };
  });
}

/** Asks for the rates of a Manager's batch, as part of it. */
export async function requestRates(tx: AuditTransaction, rates: CheckedRate[], batchId: string, actorId: string): Promise<void> {
  for (const { current, ratePaisePerGram } of rates) {
    await requestChange(tx, categoryKind, current, { ...current.values, ratePaisePerGram }, actorId, batchId);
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
