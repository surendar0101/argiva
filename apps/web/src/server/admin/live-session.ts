import { sessions, twoFactors, users } from '@argiva/db';
import type { AdminAction } from '@argiva/domain';
import { and, eq, sql } from 'drizzle-orm';
import { evaluateAccess, type AdminSession } from '../auth/guard';
import type { AuditTransaction } from './audit';
import { stop } from './pricing-shared';

/**
 * Checks, inside the caller's transaction, that the session is still usable for this action by the
 * same rule as the admin pages: it exists, belongs to the viewer, has not run out, and has passed the
 * authenticator step where the person needs one. The row is locked (`for share`) so that signing out
 * waits for the change to finish. Take it after `requireActor`, which locks the person's row first.
 */
export async function requireLiveSession(tx: AuditTransaction, session: AdminSession, action: AdminAction): Promise<void> {
  const [row] = await tx
    .select({
      userId: sessions.userId,
      expiresAt: sessions.expiresAt,
      mfaVerifiedAt: sessions.mfaVerifiedAt,
      now: sql<Date | string>`now()`,
    })
    .from(sessions)
    .where(eq(sessions.token, session.sessionToken))
    .for('share');
  if (!row || row.userId !== session.viewer.id) stop('signed_out');
  const [user] = await tx
    .select({
      id: users.id,
      role: users.role,
      active: users.active,
      mustChangePassword: users.mustChangePassword,
      authenticatorEnrolled: sql<boolean>`exists (select 1 from ${twoFactors} where ${and(
        eq(twoFactors.userId, users.id),
        eq(twoFactors.verified, true),
      )})`,
    })
    .from(users)
    .where(eq(users.id, row.userId));
  const outcome = evaluateAccess(
    {
      now: new Date(row.now),
      session: { userId: row.userId, expiresAt: row.expiresAt, mfaVerifiedAt: row.mfaVerifiedAt },
      user: user ?? null,
    },
    action,
  );
  if (outcome === 'forbidden') stop('forbidden');
  if (outcome !== 'allow') stop('signed_out');
}
