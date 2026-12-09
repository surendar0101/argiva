import { getDb, rateLimits, sessions } from '@argiva/db';
import { eq, sql } from 'drizzle-orm';

/**
 * Per-person limits on the admin sign-in steps and on photo uploads, counted in the `rate_limits`
 * table. The password and code locks (10 wrong in a row) are what stop guessing; these bound
 * bursts, so one person's requests cannot queue up behind their row lock and hold every database
 * connection, or fill the photo storage.
 *
 * The sign-in library shares the table and removes rows whose `lastRequest` is more than about a
 * minute in the past. These rows therefore keep the time their window ENDS in `lastRequest`, so a
 * running window of any length is never removed.
 */
export const ACTION_LIMITS = {
  /** Authenticator and backup codes, including the first code during set-up. */
  code: { max: 5, windowSeconds: 60 },
  /** Starting (or restarting) authenticator set-up. */
  enrol: { max: 3, windowSeconds: 60 },
  /** Changing one's own password. */
  password: { max: 5, windowSeconds: 60 },
  /** Asking for a photo upload link. */
  upload: { max: 30, windowSeconds: 600 },
} as const satisfies Record<string, { max: number; windowSeconds: number }>;

export type LimitedAction = keyof typeof ACTION_LIMITS;

export interface ActionLimitDeps {
  db: ReturnType<typeof getDb>;
}

/** The database clock in milliseconds, as the table stores it. */
const NOW_MS = sql`(extract(epoch from clock_timestamp()) * 1000)::bigint`;

/**
 * Counts one try for the person behind this session; false when they have had too many in the
 * current window. Without a session nothing is counted: the action itself refuses it.
 */
export async function allowAction(kind: LimitedAction, sessionToken: string, deps: ActionLimitDeps = { db: getDb() }): Promise<boolean> {
  const [session] = await deps.db.select({ userId: sessions.userId }).from(sessions).where(eq(sessions.token, sessionToken)).limit(1);
  if (!session) return true;
  return allowActionFor(kind, session.userId, deps);
}

/**
 * Counts one try for this person; false when they have had too many in the current window. One
 * statement, so tries arriving together are each counted. A refused try does not extend the window.
 */
export async function allowActionFor(kind: LimitedAction, userId: string, deps: ActionLimitDeps = { db: getDb() }): Promise<boolean> {
  const { max, windowSeconds } = ACTION_LIMITS[kind];
  const windowEnd = sql`${NOW_MS} + ${windowSeconds * 1000}`;
  const ended = sql`${rateLimits.lastRequest} <= ${NOW_MS}`;
  const [row] = await deps.db
    .insert(rateLimits)
    .values({ key: `admin-action:${kind}:${userId}`, count: 1, lastRequest: windowEnd })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${ended} then 1 else least(${rateLimits.count} + 1, ${max + 1}) end`,
        // When the window ends (see the note at the top).
        lastRequest: sql`case when ${ended} then ${windowEnd} else ${rateLimits.lastRequest} end`,
      },
    })
    .returning({ count: rateLimits.count });
  return row !== undefined && row.count <= max;
}
