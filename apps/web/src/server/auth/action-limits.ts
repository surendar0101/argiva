import { getDb, rateLimits, sessions } from '@argiva/db';
import { eq, sql } from 'drizzle-orm';

/**
 * Per-person limits on the admin sign-in steps, counted in the `rate_limits` table. The password
 * and code locks (10 wrong in a row) are what stop guessing; these bound bursts, so one person's
 * requests cannot queue up behind their row lock and hold every database connection.
 *
 * A window may not be longer than 60 seconds: the sign-in library clears rows of this table that
 * are older than its own longest window.
 */
export const ACTION_LIMITS = {
  /** Authenticator and backup codes, including the first code during set-up. */
  code: { max: 5, windowSeconds: 60 },
  /** Starting (or restarting) authenticator set-up. */
  enrol: { max: 3, windowSeconds: 60 },
  /** Changing one's own password. */
  password: { max: 5, windowSeconds: 60 },
} as const satisfies Record<string, { max: number; windowSeconds: number }>;

export type LimitedAction = keyof typeof ACTION_LIMITS;

export interface ActionLimitDeps {
  db: ReturnType<typeof getDb>;
}

/** The database clock in milliseconds, as the table stores it. */
const NOW_MS = sql`(extract(epoch from clock_timestamp()) * 1000)::bigint`;

/**
 * Counts one try for the person behind this session; false when they have had too many in the
 * current window. One statement, so tries arriving together are each counted. A refused try does
 * not extend the window. Without a session nothing is counted: the action itself refuses it.
 */
export async function allowAction(kind: LimitedAction, sessionToken: string, deps: ActionLimitDeps = { db: getDb() }): Promise<boolean> {
  const [session] = await deps.db.select({ userId: sessions.userId }).from(sessions).where(eq(sessions.token, sessionToken)).limit(1);
  if (!session) return true;
  const { max, windowSeconds } = ACTION_LIMITS[kind];
  const expired = sql`${rateLimits.lastRequest} <= ${NOW_MS} - ${windowSeconds * 1000}`;
  const [row] = await deps.db
    .insert(rateLimits)
    .values({ key: `admin-action:${kind}:${session.userId}`, count: 1, lastRequest: NOW_MS })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else least(${rateLimits.count} + 1, ${max + 1}) end`,
        // The start of the window.
        lastRequest: sql`case when ${expired} then ${NOW_MS} else ${rateLimits.lastRequest} end`,
      },
    })
    .returning({ count: rateLimits.count });
  return row !== undefined && row.count <= max;
}
