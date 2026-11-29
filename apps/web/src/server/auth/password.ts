import { accounts, getDb, sessions, twoFactors, users } from '@argiva/db';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq, ne } from 'drizzle-orm';
import { recordAudit, recordRefusalAudit, type AuditEntry } from '../admin/audit';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './access';
import { clearWrongPasswords, recordWrongPassword } from './auth';
import { evaluateAccess } from './guard';
import { lockPerson } from './mfa';

/**
 * Changing one's own password. This replaces the library's /change-password, which is switched
 * off (auth.ts): its lock check and its write did not hold the person's row, so a change in flight
 * could overwrite an Owner's reset made a moment earlier.
 */

export type ChangePasswordResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'no_session' | 'code_required' | 'password_locked' | 'too_short' | 'too_long' | 'same_password' | 'wrong_password';
    };

export interface PasswordDeps {
  db: ReturnType<typeof getDb>;
}

/**
 * One transaction that first locks the person's `users` row (mfa.ts lockPerson: the lock order
 * used everywhere), then re-checks the session, active and the lock, verifies the current
 * password (a wrong one counts towards the 10-in-a-row lock), and writes the new hash. It clears
 * mustChangePassword, confirms the email (they have now signed in with the password and changed
 * it), ends every OTHER session of the person and records it in the audit log.
 *
 * Works while mustChangePassword is true (its main use: the temporary password, before the
 * authenticator step, which is the guard's order). A later change needs the authenticator step
 * wherever the guard needs it, so a stolen password alone cannot lock the real person out.
 */
export async function changeOwnPassword(
  sessionToken: string,
  currentPassword: string,
  newPassword: string,
  deps: PasswordDeps = { db: getDb() },
): Promise<ChangePasswordResult> {
  let auditError: Error | undefined;
  const result = await deps.db.transaction(async (tx): Promise<ChangePasswordResult> => {
    const person = await lockPerson(tx, sessionToken);
    if (!person) return { ok: false, reason: 'no_session' };
    if (person.mustChangePassword === false && (await codeStepRequired(tx, person))) return { ok: false, reason: 'code_required' };
    if (person.passwordLocked) {
      auditError = await recordRefusalAudit(tx, audit(person.userId, 'password.change_failed', { reason: 'locked' }));
      return { ok: false, reason: 'password_locked' };
    }
    if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) return { ok: false, reason: 'too_short' };
    if (newPassword.length > MAX_PASSWORD_LENGTH) return { ok: false, reason: 'too_long' };
    if (newPassword === currentPassword) return { ok: false, reason: 'same_password' };

    const who = { id: person.userId };
    const [credential] = await tx
      .select({ id: accounts.id, hash: accounts.password })
      .from(accounts)
      .where(and(eq(accounts.userId, person.userId), eq(accounts.providerId, 'credential')))
      .limit(1);
    const passwordOk =
      typeof credential?.hash === 'string' &&
      typeof currentPassword === 'string' &&
      currentPassword.length <= MAX_PASSWORD_LENGTH &&
      (await verifyPassword({ hash: credential.hash, password: currentPassword }));
    if (!passwordOk) {
      // Returned, not thrown, so the count commits even if the audit write fails.
      await recordWrongPassword(tx, who);
      auditError = await recordRefusalAudit(tx, audit(person.userId, 'password.change_failed', { reason: 'wrong_password' }));
      return { ok: false, reason: 'wrong_password' };
    }
    await clearWrongPasswords(tx, who);

    await tx
      .update(accounts)
      .set({ password: await hashPassword(newPassword), updatedAt: new Date() })
      .where(eq(accounts.id, credential.id));
    await tx
      .update(users)
      .set({ mustChangePassword: false, emailVerified: true, updatedAt: new Date() })
      .where(eq(users.id, person.userId));
    await tx.delete(sessions).where(and(eq(sessions.userId, person.userId), ne(sessions.id, person.sessionId)));
    await recordAudit(tx, audit(person.userId, 'password.changed'));
    return { ok: true };
  });
  if (auditError) throw auditError;
  return result;
}

type Tx = Parameters<Parameters<PasswordDeps['db']['transaction']>[0]>[0];

/** True when the guard would send this session to the authenticator step (set up or enter a code). */
async function codeStepRequired(tx: Tx, person: NonNullable<Awaited<ReturnType<typeof lockPerson>>>): Promise<boolean> {
  const [factor] = await tx
    .select({ id: twoFactors.id })
    .from(twoFactors)
    .where(and(eq(twoFactors.userId, person.userId), eq(twoFactors.verified, true)))
    .limit(1);
  const outcome = evaluateAccess(
    {
      now: new Date(),
      session: { userId: person.userId, expiresAt: person.expiresAt, mfaVerifiedAt: person.mfaVerifiedAt },
      user: { id: person.userId, role: person.role, active: true, mustChangePassword: false, authenticatorEnrolled: Boolean(factor) },
    },
    // Every admin role may view prices, so only the steps before the permission decide.
    'pricing.view',
  );
  return outcome === 'enrol_code' || outcome === 'enter_code';
}

const audit = (userId: string, action: 'password.changed' | 'password.change_failed', details?: { reason: string }): AuditEntry => ({
  userId,
  action,
  entityType: 'user',
  entityId: userId,
  ...(details ? { details } : {}),
});

