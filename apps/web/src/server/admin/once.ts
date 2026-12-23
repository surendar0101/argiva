import { adminOnce } from '@argiva/db';
import { eq, sql } from 'drizzle-orm';
import type { AuditTransaction } from './audit';
import { isId, stop } from './pricing-shared';

/**
 * Doing a save once. A screen makes a new token (a UUID) for each thing the person means to do and
 * sends it again when it retries, so a double tap, or a retry after the answer was lost, gets the
 * first answer back instead of doing the work twice.
 */

/** How long a token is remembered, and how many older ones each new one clears away. */
const KEPT_HOURS = 24;
const CLEARED_AT_A_TIME = 50;

/** `T` as it comes back from JSON; whatever would be lost or changed on the way is `never`. */
type Json<T> = T extends string | number | boolean | null
  ? T
  : T extends undefined | bigint | symbol | Date | ((...args: never[]) => unknown)
    ? never
    : T extends object
      ? { [K in keyof T]: Json<T[K]> }
      : never;

/** Never for an answer that may say `ok: false`. */
type NotRefused<T> = 'ok' extends keyof T ? (false extends T[keyof T & 'ok'] ? never : unknown) : unknown;

/**
 * Runs `work` for a new token and stores its answer, all in the caller's transaction, which must be
 * the usual read committed one. A second call with the token waits for the first to finish.
 *
 * `work` refuses by throwing (`stop`), which undoes the token with everything else, so a retry does
 * the work. A refusal it returns would be kept as the answer, and the answer is stored as JSON, so
 * the types allow neither.
 *
 * Call this after the pricing lock (see pricing-shared.ts): a call holding a token and waiting for
 * the lock, while the lock's holder waits for that token, would deadlock. Never catch an error around
 * it and then commit: a token with no answer would stay, and refuse every retry.
 */
export async function once<T extends object>(
  tx: AuditTransaction,
  input: { token: string; userId: string; action: string },
  work: () => Promise<T & NoInfer<Json<T> & NotRefused<T>>>,
): Promise<T> {
  const { token, userId, action } = input;
  if (!isId(token)) stop('invalid_details');
  // While another transaction holds the same token, this waits, then inserts only if that one failed.
  const [fresh] = await tx.insert(adminOnce).values({ token, userId, action }).onConflictDoNothing().returning({ token: adminOnce.token });
  if (!fresh) {
    const [first] = await tx.select().from(adminOnce).where(eq(adminOnce.token, token));
    // Somebody else's token, or one used for something else, is never answered.
    if (!first?.answer || first.userId !== userId || first.action !== action) stop('invalid_details');
    return first.answer as T;
  }
  // Rows another save is already clearing are skipped, so two saves never wait for each other here.
  // An array is filled once, so the limit holds. With `in (select ...)` Postgres may run the select
  // again for each row, and each run skips the rows already deleted and takes more.
  await tx.execute(sql`delete from ${adminOnce} where ${adminOnce.token} = any(array(
    select ${adminOnce.token} from ${adminOnce}
    where ${adminOnce.createdAt} < now() - make_interval(hours => ${KEPT_HOURS})
    limit ${CLEARED_AT_A_TIME} for update skip locked
  ))`);
  const answer = await work();
  await tx.update(adminOnce).set({ answer }).where(eq(adminOnce.token, token));
  return answer;
}
