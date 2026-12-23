/**
 * Reads for pages: no transaction and no locks, so nothing waits that need not. A write never comes
 * this way; it keeps `inTransaction`, `requireActor` and its locks.
 *
 * Each statement sees the database at its own moment, as it also did inside a read transaction
 * (read committed). A read whose parts must not be newer than one another asks for them in order.
 */
import { users } from '@argiva/db';
import type { AdminAction, AdminRole } from '@argiva/domain';
import { eq } from 'drizzle-orm';
import type { Viewer } from '../auth/guard';
import { databaseProblem, mayAct, mayAttempt, Refused, refuse, stop, type PricingDeps, type PricingRefusal } from './pricing-shared';

/** What a read needs of the database: a transaction satisfies it too, so writes can share the helpers. */
export type Reader = Pick<PricingDeps['db'], 'select'>;

/** As `requireActor`, without the lock. */
async function storedRole(db: Reader, viewer: Viewer, action: AdminAction): Promise<AdminRole> {
  const [actor] = await db
    .select({ role: users.role, active: users.active, mustChangePassword: users.mustChangePassword })
    .from(users)
    .where(eq(users.id, viewer.id));
  if (!mayAct(actor, action)) stop('forbidden');
  return actor!.role as AdminRole;
}

function failedRead(error: unknown): PricingRefusal {
  if (error instanceof Refused) return error.refusal;
  // Only a short code or error name: messages can hold values and addresses.
  console.error('pricing admin: the read failed', databaseProblem(error).code ?? (error instanceof Error ? error.name : 'unknown'));
  return refuse('unavailable');
}

/**
 * A read for a page: no transaction, no locks. The person is checked in the database at the same
 * time; if refused, the data is dropped. `work` awaits `role` before a query that depends on it.
 */
export async function readFor<T>(
  deps: PricingDeps,
  viewer: Viewer,
  action: AdminAction,
  work: (db: PricingDeps['db'], role: Promise<AdminRole>) => Promise<T>,
): Promise<T | PricingRefusal> {
  if (!mayAttempt(viewer, action)) return refuse('forbidden');
  const role = storedRole(deps.db, viewer, action);
  const [person, data] = await Promise.allSettled([role, (async () => work(deps.db, role))()]);
  // The person first: a refused person learns nothing, not even that something does not exist.
  if (person.status === 'rejected') return failedRead(person.reason);
  if (data.status === 'rejected') return failedRead(data.reason);
  return data.value;
}
