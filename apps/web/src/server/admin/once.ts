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

/**
 * Runs `work` for a new token and stores its answer, all in the caller's transaction, which must be
 * the usual read committed one. A second call with the token waits for the first to finish.
 *
 * `work` refuses by throwing (`stop`), which undoes the token with everything else, so a retry does
 * the work. A refusal it returns would be kept as the answer. The answer is stored as JSON, so it
 * holds plain values only.
 */
export async function once<T extends object>(
  tx: AuditTransaction,
  input: { token: string; userId: string; action: string },
  work: () => Promise<T>,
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
  await tx.execute(sql`delete from ${adminOnce} where ${adminOnce.token} in (
    select ${adminOnce.token} from ${adminOnce}
    where ${adminOnce.createdAt} < now() - make_interval(hours => ${KEPT_HOURS})
    limit ${CLEARED_AT_A_TIME} for update skip locked
  )`);
  const answer = await work();
  await tx.update(adminOnce).set({ answer }).where(eq(adminOnce.token, token));
  return answer;
}
