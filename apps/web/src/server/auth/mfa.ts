import { accounts, getDb, sessions, twoFactors, users } from '@argiva/db';
import { base32 } from '@better-auth/utils/base32';
import { createOTP } from '@better-auth/utils/otp';
import { generateRandomString, symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto';
import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, recordRefusalAudit, type AuditDetails, type AuditEntry } from '../admin/audit';
import { APP_NAME, clearWrongPasswords, getAuth, recordWrongPassword, type Auth } from './auth';

/**
 * Setting up an authenticator and the authenticator step for an existing session (after a
 * password or Google sign-in, or just after set-up). The library's own set-up and code endpoints
 * are switched off (see auth.ts). These functions are the only way to set one up or pass the step.
 */

/** Wrong codes in a row (authenticator and backup codes together) before the code step locks. */
export const CODE_LOCK_THRESHOLD = 10;
/** How long the code step stays locked. */
export const CODE_LOCK_SECONDS = 15 * 60;

export type CodeResult =
  | { ok: true }
  | { ok: false; reason: 'invalid_code' | 'locked' | 'not_enrolled' | 'no_session' | 'change_password' };

export interface MfaDeps {
  auth: Auth;
  db: ReturnType<typeof getDb>;
}

const defaultDeps = (): MfaDeps => ({ auth: getAuth(), db: getDb() });

/** Same settings as the plugin: 6 digits, 30 seconds, one step either side. */
const TOTP = { digits: 6, period: 30 } as const;
const TOTP_FORMAT = /^\d{6}$/;
/** The plugin's backup code shape: 10 letters or digits, shown as two groups of five. */
const BACKUP_FORMAT = /^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/;
/** Secrets imported from elsewhere are stored as `base32:<secret>` (the plugin's rule). */
const BASE32_PREFIX = 'base32:';

type Kind = 'totp' | 'backup';
type Key = Awaited<Auth['$context']>['secretConfig'];

class SessionGone extends Error {}

export type EnrolmentResult =
  | {
      ok: true;
      /** otpauth:// address for the QR code. */
      totpURI: string;
      /** The same secret as text, for typing into an app by hand. */
      manualKey: string;
      /** Ten single-use backup codes; shown once, never again. */
      backupCodes: string[];
    }
  | { ok: false; reason: 'no_session' | 'change_password' | 'wrong_password' | 'password_locked' | 'already_enrolled' };

/** The plugin's backup code generator: ten codes of 10 letters and digits, shown as 5-5. */
const BACKUP_CODE_COUNT = 10;
const newBackupCode = () => {
  const code = generateRandomString(10, 'a-z', '0-9', 'A-Z');
  return `${code.slice(0, 5)}-${code.slice(5)}`;
};

type Tx = Parameters<Parameters<MfaDeps['db']['transaction']>[0]>[0];

/**
 * Lock order, the same everywhere so nothing can deadlock: the person's `users` row first
 * (`for no key update`, which does not block a new session row referencing the person), then
 * their `two_factors` row. Everything that decides is read after the `users` lock, so a change
 * committed while a call waited (deactivation, sign-out, password change or reset, an Owner
 * reset) is always seen.
 */
export async function lockPerson(tx: Tx, sessionToken: string) {
  const [owner] = await tx.select({ userId: sessions.userId }).from(sessions).where(eq(sessions.token, sessionToken)).limit(1);
  if (!owner) return null;
  const [user] = await tx
    .select({
      active: users.active,
      email: users.email,
      role: users.role,
      mustChangePassword: users.mustChangePassword,
      // Database clock, like the lock itself.
      passwordLocked: sql<boolean>`coalesce(${users.signInLockedUntil} > now(), false)`,
    })
    .from(users)
    .where(eq(users.id, owner.userId))
    .limit(1)
    .for('no key update');
  // Read again after the lock: the session may have ended while this call waited.
  const [session] = await tx
    .select({ id: sessions.id, expiresAt: sessions.expiresAt, mfaVerifiedAt: sessions.mfaVerifiedAt })
    .from(sessions)
    .where(and(eq(sessions.token, sessionToken), eq(sessions.userId, owner.userId)))
    .limit(1);
  // Server clock for session expiry, as the library uses.
  if (!user || user.active !== true || !session || !(session.expiresAt > new Date())) return null;
  return {
    userId: owner.userId,
    sessionId: session.id,
    email: user.email,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
    passwordLocked: user.passwordLocked,
    expiresAt: session.expiresAt,
    mfaVerifiedAt: session.mfaVerifiedAt,
  };
}

/**
 * Starts (or restarts) setting up an authenticator: checks the password (counted towards the
 * password lock), then stores a new secret and backup codes as unconfirmed. The first correct
 * `verifyCode` confirms it.
 *
 * One transaction that locks the person (see lockPerson), so parallel calls run one after
 * another: at most 10 wrong passwords in a row are ever checked, and every check uses the
 * current session, password and status. Restarting is allowed until the first code is
 * confirmed, so someone who loses the set-up screen can begin again. A confirmed authenticator
 * is never replaced: the write is `insert ... on conflict do update ... where verified is not
 * true` on the unique user row, inside the same transaction.
 */
export async function startEnrolment(sessionToken: string, password: string, deps: MfaDeps = defaultDeps()): Promise<EnrolmentResult> {
  const context = await deps.auth.$context;
  const key = context.secretConfig;
  return deps.db.transaction(async (tx): Promise<EnrolmentResult> => {
    const person = await lockPerson(tx, sessionToken);
    if (!person) return { ok: false, reason: 'no_session' };
    if (person.mustChangePassword !== false) return { ok: false, reason: 'change_password' };
    if (person.passwordLocked) return { ok: false, reason: 'password_locked' };

    const who = { id: person.userId };
    const [credential] = await tx
      .select({ hash: accounts.password })
      .from(accounts)
      .where(and(eq(accounts.userId, person.userId), eq(accounts.providerId, 'credential')))
      .limit(1);
    const passwordOk =
      typeof credential?.hash === 'string' &&
      password.length <= context.password.config.maxPasswordLength &&
      (await context.password.verify({ hash: credential.hash, password }));
    // Returned, not thrown, so the count is committed.
    if (!passwordOk) {
      await recordWrongPassword(tx, who);
      return { ok: false, reason: 'wrong_password' };
    }
    await clearWrongPasswords(tx, who);

    const secret = generateRandomString(32);
    const backupCodes = Array.from({ length: BACKUP_CODE_COUNT }, newBackupCode);
    const values = {
      userId: person.userId,
      secret: await symmetricEncrypt({ key, data: secret }),
      backupCodes: await symmetricEncrypt({ key, data: JSON.stringify(backupCodes) }),
      verified: false,
    };
    const written = await tx
      .insert(twoFactors)
      .values(values)
      .onConflictDoUpdate({
        target: twoFactors.userId,
        set: { secret: values.secret, backupCodes: values.backupCodes },
        // Never touches a confirmed authenticator.
        setWhere: sql`${twoFactors.verified} is not true`,
      })
      .returning({ id: twoFactors.id });
    if (written.length === 0) return { ok: false, reason: 'already_enrolled' };

    const totpURI = createOTP(secret, TOTP).url(APP_NAME, person.email);
    return { ok: true, totpURI, manualKey: new URL(totpURI).searchParams.get('secret') ?? '', backupCodes };
  });
}

/** Checks an authenticator code; on success marks this session as having passed the step. */
export function verifyCode(sessionToken: string, code: string, deps: MfaDeps = defaultDeps()): Promise<CodeResult> {
  return attempt('totp', sessionToken, code.replace(/\s+/g, ''), deps);
}

/** Checks a backup code and uses it up; on success marks this session as having passed the step. */
export function verifyBackupCode(sessionToken: string, code: string, deps: MfaDeps = defaultDeps()): Promise<CodeResult> {
  return attempt('backup', sessionToken, code.trim(), deps);
}

async function attempt(kind: Kind, sessionToken: string, code: string, deps: MfaDeps): Promise<CodeResult> {
  const key = (await deps.auth.$context).secretConfig;
  const method = kind === 'totp' ? 'authenticator' : 'backup';
  // A failed audit write for a refusal is thrown after the commit, so the wrong-code count stays.
  let auditError: Error | undefined;
  let result: CodeResult;
  try {
    result = await deps.db.transaction(async (tx) => {
      const session = await lockPerson(tx, sessionToken);
      if (!session) return refused('no_session');
      // The temporary password is changed first (the guard's order), even for a direct call.
      if (session.mustChangePassword !== false) return refused('change_password');

      const failure = async (reason: 'invalid_code' | 'malformed' | 'locked') => {
        auditError = await recordRefusalAudit(tx, codeAudit(session.userId, 'code.failed', { method, reason }));
        return refused(reason === 'locked' ? 'locked' : 'invalid_code');
      };

      // Locks the person's authenticator row: parallel attempts run one after another, so every
      // wrong code is counted and a backup code is used once only.
      const [factor] = await tx
        .select({
          id: twoFactors.id,
          secret: twoFactors.secret,
          backupCodes: twoFactors.backupCodes,
          verified: twoFactors.verified,
          failed: twoFactors.failedVerificationCount,
          // Database clock, like the lock itself.
          locked: sql<boolean>`coalesce(${twoFactors.lockedUntil} > now(), false)`,
          lockExpired: sql<boolean>`coalesce(${twoFactors.lockedUntil} <= now(), false)`,
        })
        .from(twoFactors)
        .where(eq(twoFactors.userId, session.userId))
        .limit(1)
        .for('update');
      if (!factor) return refused('not_enrolled');
      // Backup codes cannot finish a set-up; the first authenticator code does.
      if (kind === 'backup' && factor.verified !== true) return refused('not_enrolled');
      if (factor.locked) return failure('locked');
      const failedSoFar = factor.lockExpired ? 0 : (factor.failed ?? 0);
      if (failedSoFar >= CODE_LOCK_THRESHOLD) {
        await tx.update(twoFactors).set({ lockedUntil: lockFromNow() }).where(eq(twoFactors.id, factor.id));
        return failure('locked');
      }
      // A malformed code cannot be right, so it is refused without counting.
      if (!(kind === 'totp' ? TOTP_FORMAT : BACKUP_FORMAT).test(code)) return failure('malformed');

      const remainingBackupCodes = kind === 'backup' ? await useBackupCode(factor.backupCodes, code, key) : null;
      const correct = kind === 'totp' ? await totpMatches(factor.secret, code, key) : remainingBackupCodes !== null;

      if (!correct) {
        const failed = failedSoFar + 1;
        await tx
          .update(twoFactors)
          .set({ failedVerificationCount: failed, lockedUntil: failed >= CODE_LOCK_THRESHOLD ? lockFromNow() : null })
          .where(eq(twoFactors.id, factor.id));
        return failure('invalid_code');
      }

      await tx
        .update(twoFactors)
        .set({
          failedVerificationCount: 0,
          lockedUntil: null,
          ...(kind === 'totp' ? { verified: true } : {}),
          ...(remainingBackupCodes ? { backupCodes: await symmetricEncrypt({ key, data: JSON.stringify(remainingBackupCodes) }) } : {}),
        })
        .where(eq(twoFactors.id, factor.id));
      const marked = await tx
        .update(sessions)
        .set({ mfaVerifiedAt: sql`now()` })
        .where(eq(sessions.id, session.sessionId))
        .returning({ id: sessions.id });
      // Ended meanwhile (signed out or deactivated): undo, so a backup code is not lost.
      if (marked.length === 0) throw new SessionGone();
      // In the same transaction: if it cannot be written, the code is not accepted (nor used up).
      await recordAudit(tx, codeAudit(session.userId, 'code.verified', { method, enrolment: factor.verified !== true }));
      return { ok: true } as const;
    });
  } catch (error) {
    if (error instanceof SessionGone) return refused('no_session');
    throw error;
  }
  if (auditError) throw auditError;
  return result;
}

const codeAudit = (userId: string, action: 'code.verified' | 'code.failed', details: AuditDetails): AuditEntry => ({
  userId,
  action,
  entityType: 'user',
  entityId: userId,
  details,
});

const refused = (reason: Exclude<CodeResult, { ok: true }>['reason']): CodeResult => ({ ok: false, reason });
const lockFromNow = () => sql`now() + make_interval(secs => ${CODE_LOCK_SECONDS})`;

async function totpMatches(encryptedSecret: string, code: string, key: Key): Promise<boolean> {
  const stored = await symmetricDecrypt({ key, data: encryptedSecret });
  const secret = stored.startsWith(BASE32_PREFIX) ? base32.decode(stored.slice(BASE32_PREFIX.length).toUpperCase()) : stored;
  return createOTP(secret, TOTP).verify(code);
}

/** The backup codes left after using `code`, or null when `code` is not one of them. */
async function useBackupCode(encryptedCodes: string, code: string, key: Key): Promise<string[] | null> {
  let codes: unknown;
  try {
    codes = JSON.parse(await symmetricDecrypt({ key, data: encryptedCodes }));
  } catch {
    return null;
  }
  if (!Array.isArray(codes) || !codes.every((c): c is string => typeof c === 'string')) return null;
  if (!codes.includes(code)) return null;
  return codes.filter((c) => c !== code);
}
