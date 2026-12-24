import { getConfig, requireAuthConfig, type AuthConfig } from '@argiva/config';
import {
  accounts,
  getDb,
  rateLimits,
  sessions,
  twoFactors,
  userRoleEnum,
  users,
  verifications,
} from '@argiva/db';
import { databaseErrorCode, redactDatabaseError } from '@argiva/db/redact';
import { APIError, BASE_ERROR_CODES, betterAuth, type BetterAuthOptions } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { createAuthMiddleware, isAPIError } from 'better-auth/api';
import { deleteSessionCookie } from 'better-auth/cookies';
import { twoFactor } from 'better-auth/plugins/two-factor';
import { and, eq, gt, sql } from 'drizzle-orm';
import { recordAudit, recordRefusalAudit, UNKNOWN_ENTITY, type AuditEntry } from '../admin/audit';
import {
  IDLE_TIMEOUT_SECONDS,
  isSignInAllowed,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  SESSION_REFRESH_SECONDS,
  SIGN_IN_LOCK_SECONDS,
  SIGN_IN_LOCK_THRESHOLD,
  type SignInProvider,
} from './access';

type Database = ReturnType<typeof getDb>;

export interface AuthDeps {
  db: Database;
  /** The site's public address (APP_BASE_URL); sign-in lives under /api/auth. */
  baseUrl: string;
  auth: AuthConfig;
  logLevel?: 'debug' | 'info' | 'warn' | 'error';
  /** TRUSTED_PROXY_RANGES: proxies in front of the app (for example Cloudflare's published ranges). */
  trustedProxyRanges?: string[];
}

/** Where a refused or failed Google sign-in lands; the screen shows one plain message. */
const GOOGLE_PROBLEM_PATH = '/admin/sign-in?problem=google';

/** Name shown in authenticator apps. */
export const APP_NAME = 'ARGIVA Silvers';

/** A proxy on the same machine is always trusted. */
const LOOPBACK_RANGES = ['127.0.0.0/8', '::1/128'];

/**
 * How the client address is found for rate limits. The library walks X-Forwarded-For from
 * the right and takes the first entry outside the trusted ranges.
 *
 * - Direct to Cloud Run (run.app), nothing configured: Google appends the real address on the
 *   right, so a forged entry on the left is ignored.
 * - Behind Cloudflare: the right-most entry is Cloudflare's edge. The Owner sets Cloudflare's
 *   published ranges in TRUSTED_PROXY_RANGES, or everyone behind one edge shares a bucket.
 *
 * Loopback is always in the list because with an empty list the library refuses any header
 * with several entries, which would put every visitor in one shared bucket.
 */
export function ipAddressOptions(trustedProxyRanges: readonly string[] = []) {
  return {
    ipAddressHeaders: ['x-forwarded-for'],
    trustedProxies: [...LOOPBACK_RANGES, ...trustedProxyRanges],
  };
}

/**
 * The library's authenticator set-up and code checks; refused over HTTP and through `auth.api`.
 * mfa.ts does all of it instead:
 * - with a session, verify-totp and verify-backup-code count no wrong codes;
 * - get-totp-uri hands the unconfirmed secret to anyone with the password;
 * - enable can overwrite a secret without a lock, racing the first code.
 */
const AUTHENTICATOR_PATHS = [
  '/two-factor/enable',
  '/two-factor/get-totp-uri',
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
] as const;

/**
 * The library's change-password: its lock check and its write do not hold the person's row, so a
 * change in flight could overwrite an Owner's reset. password.ts changeOwnPassword replaces it.
 */
const CHANGE_PASSWORD_PATH = '/change-password';

/**
 * The library's reset link, which redirects even for a made-up token. There are no reset emails.
 * disabledPaths matches the exact address, so it cannot cover the token; the before hook sees
 * this route pattern.
 */
const RESET_LINK_PATH = '/reset-password/:token';

/**
 * Refused by the before hook, by route pattern: the authenticator and change-password paths, also
 * in disabledPaths (this catches other spellings and `auth.api` calls), and the reset link.
 */
const REFUSED_PATHS: ReadonlySet<string> = new Set([...AUTHENTICATOR_PATHS, CHANGE_PASSWORD_PATH, RESET_LINK_PATH]);

/**
 * Endpoints the admin never uses. People cannot sign up, change their own profile, email
 * or session fields, reset passwords by email, or link accounts by hand; the Owner does
 * all of that. Server-side `auth.api` calls are not affected.
 */
const DISABLED_PATHS = [
  '/sign-up/email',
  '/update-user',
  '/update-session',
  '/change-email',
  '/delete-user',
  '/delete-user/callback',
  '/request-password-reset',
  '/reset-password',
  '/send-verification-email',
  '/verify-email',
  '/link-social',
  '/unlink-account',
  '/get-access-token',
  '/refresh-token',
  '/account-info',
  // Password checks that would not count towards the lock.
  '/verify-password',
  // Never used; otherwise a session with only the password (no code yet) could call them.
  '/list-sessions',
  '/list-accounts',
  '/revoke-session',
  '/revoke-sessions',
  '/revoke-other-sessions',
  // Only the Owner removes or replaces an authenticator (by resetting it); there are no email codes.
  '/two-factor/disable',
  '/two-factor/send-otp',
  '/two-factor/verify-otp',
  '/two-factor/generate-backup-codes',
  // Set-up and codes go through mfa.ts only.
  ...AUTHENTICATOR_PATHS,
  // Changing one's own password goes through password.ts only.
  CHANGE_PASSWORD_PATH,
];

/**
 * The only enabled library endpoint that checks the person's password (better-auth 1.7.28).
 * mfa.ts startEnrolment and password.ts changeOwnPassword check it too, with the same counting.
 * It is refused while the account is locked, and every wrong password counts.
 */
const SIGN_IN_PATH = '/sign-in/email';
/** Endpoints that end in a Google session: the redirect callback (and ID tokens, used only in tests). */
const GOOGLE_SESSION_PATHS: ReadonlySet<string> = new Set(['/callback/:id', '/sign-in/social']);

/**
 * A sign-in whose audit entry cannot be written fails (ruling: fail closed). The response does not
 * say why, so nothing about the database reaches the browser.
 */
const SIGN_IN_UNAVAILABLE = { code: 'SIGN_IN_UNAVAILABLE', message: 'Sign-in is unavailable right now. Try again shortly.' } as const;

const NOT_INVITED = {
  error: 'not_invited',
  errorDescription: 'This account cannot sign in here. Ask the Owner to add you.',
} as const;

const ACCOUNT_LOCKED = {
  code: 'ACCOUNT_LOCKED',
  message: 'Too many wrong passwords. Try again in 15 minutes or ask the Owner to reset your password.',
} as const;

function providerOf(source: { method: string; oauth?: { providerId: string } | undefined }): SignInProvider | undefined {
  if (source.method === 'email-password') return 'password';
  if (source.method === 'oauth' && source.oauth?.providerId === 'google') return 'google';
  return undefined;
}

async function findPerson(db: Database, where: { id?: string | undefined; email?: string | undefined }) {
  const condition = where.id ? eq(users.id, where.id) : where.email ? eq(users.email, where.email.toLowerCase()) : undefined;
  if (!condition) return undefined;
  const [row] = await db.select({ id: users.id, active: users.active }).from(users).where(condition).limit(1);
  return row;
}

const idleDeadline = () => new Date(Date.now() + IDLE_TIMEOUT_SECONDS * 1000);
const earlier = (a: Date, b: Date) => (a < b ? a : b);
const emailFromBody = (body: unknown) =>
  typeof body === 'object' && body !== null && typeof (body as { email?: unknown }).email === 'string'
    ? (body as { email: string }).email.toLowerCase()
    : undefined;

/** Google settings: sign-in only for people already added; never creates anyone. */
export function googleProviderOptions(google: NonNullable<AuthConfig['google']>) {
  return {
    clientId: google.clientId,
    clientSecret: google.clientSecret,
    disableSignUp: true,
    disableImplicitSignUp: true,
    // Only the redirect flow is used; no ID tokens posted by the browser.
    disableIdTokenSignIn: true,
    // Never overwrite the name or email the Owner entered.
    overrideUserInfoOnSignIn: false,
    prompt: 'select_account' as const,
  };
}

/** Who a password check is about. */
export type PasswordOwner = { email: string } | { id: string };
/** The database, or a transaction on it (so a caller can lock the person's row first). */
export type DatabaseOrTransaction = Database | Parameters<Parameters<Database['transaction']>[0]>[0];
const whoIs = (who: PasswordOwner) => ('email' in who ? eq(users.email, who.email) : eq(users.id, who.id));

/** Counts a wrong password; the 10th in a row locks password checks for 15 minutes (database clock). */
export function recordWrongPassword(db: DatabaseOrTransaction, who: PasswordOwner) {
  return db
    .update(users)
    .set({
      failedSignInCount: sql`case when ${users.failedSignInCount} + 1 >= ${SIGN_IN_LOCK_THRESHOLD} then 0 else ${users.failedSignInCount} + 1 end`,
      signInLockedUntil: sql`case when ${users.failedSignInCount} + 1 >= ${SIGN_IN_LOCK_THRESHOLD} then now() + make_interval(secs => ${SIGN_IN_LOCK_SECONDS}) else ${users.signInLockedUntil} end`,
    })
    .where(whoIs(who));
}

/** A right password clears the count. */
export function clearWrongPasswords(db: DatabaseOrTransaction, who: PasswordOwner) {
  return db
    .update(users)
    .set({ failedSignInCount: 0, signInLockedUntil: null })
    .where(and(whoIs(who), gt(users.failedSignInCount, 0)));
}

/** True while password checks are locked for this person (database clock). */
export async function isPasswordLocked(db: Database, who: PasswordOwner): Promise<boolean> {
  const [person] = await db
    .select({ locked: sql<boolean>`coalesce(${users.signInLockedUntil} > now(), false)` })
    .from(users)
    .where(whoIs(who))
    .limit(1);
  return person?.locked === true;
}

/** Writes the sign-in library's log lines, without the values of any database query. */
function writeLibraryLog(level: 'debug' | 'info' | 'warn' | 'error', message: string, ...details: unknown[]): void {
  const write = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  const line = `${new Date().toISOString()} ${level.toUpperCase()} [Better Auth]: ${String(redactDatabaseError(message))}`;
  write(line, ...details.map(redactDatabaseError));
}

/** Every sign-in setting in one place. Exported so tests can swap only Google for a stand-in. */
export function authOptions(deps: AuthDeps) {
  const { db } = deps;

  /** A password sign-in refused: counted (always) and audited, in one transaction. */
  async function refusedSignIn(email: string | undefined, kind: 'wrong' | 'locked'): Promise<void> {
    let auditError: Error | undefined;
    await db.transaction(async (tx) => {
      const [person] = email
        ? await tx.select({ id: users.id, active: users.active }).from(users).where(eq(users.email, email)).limit(1)
        : [];
      if (person && kind === 'wrong') await recordWrongPassword(tx, { id: person.id });
      const reason = kind === 'locked' ? 'locked' : person && !person.active ? 'inactive' : 'wrong_password';
      // An email nobody has is not stored: the typed text may be a password.
      auditError = await recordRefusalAudit(tx, signInAudit(null, 'sign_in.password_failed', person?.id ?? UNKNOWN_ENTITY, { reason }));
    });
    if (auditError) throw APIError.from('INTERNAL_SERVER_ERROR', SIGN_IN_UNAVAILABLE);
  }

  /**
   * A new session: audited, or undone. If the entry cannot be written, the session row is deleted
   * and the cookie cleared, so the response (500) leaves nothing usable behind.
   */
  async function auditNewSession(
    ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0],
    session: { token: string; userId: string },
    action: 'sign_in.password' | 'sign_in.google',
  ): Promise<void> {
    try {
      await db.transaction(async (tx) => {
        if (action === 'sign_in.password') await clearWrongPasswords(tx, { id: session.userId });
        await recordAudit(tx, signInAudit(session.userId, action, session.userId));
      });
    } catch (error) {
      // The code only: the error holds the session's token and the person's details.
      ctx.context.logger.error(`Sign-in refused: the audit entry could not be written (code ${databaseErrorCode(error) ?? 'unknown'})`);
      await db.delete(sessions).where(eq(sessions.token, session.token));
      deleteSessionCookie(ctx);
      throw APIError.from('INTERNAL_SERVER_ERROR', SIGN_IN_UNAVAILABLE);
    }
  }

  return {
    appName: APP_NAME,
    baseURL: deps.baseUrl,
    basePath: '/api/auth',
    secret: deps.auth.secret,
    // The library logs failed queries, as errors and as their message text.
    logger: { level: deps.logLevel ?? 'warn', log: writeLibraryLog },
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
        twoFactor: twoFactors,
        rateLimit: rateLimits,
      },
    }),
    disabledPaths: DISABLED_PATHS,
    // A Google sign-in that fails before the library knows where to go back to lands on our
    // sign-in screen, not on the library's technical error page.
    onAPIError: { errorURL: new URL(GOOGLE_PROBLEM_PATH, deps.baseUrl).toString() },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      revokeSessionsOnPasswordReset: true,
    },
    socialProviders: deps.auth.google ? { google: googleProviderOptions(deps.auth.google) } : {},
    user: {
      additionalFields: {
        // Set only by the Owner's tools, never from a request (`input: false`).
        role: { type: [...userRoleEnum], required: true, input: false },
        active: { type: 'boolean', required: false, defaultValue: true, input: false },
        mustChangePassword: { type: 'boolean', required: false, defaultValue: false, input: false },
      },
      /**
       * The invite rule. The library calls this before creating a user, before linking a
       * provider account and on every Google sign-in. Password sign-in is checked when the
       * session is created (below), because the library does not call this for it.
       */
      validateUserInfo: async ({ user, source }) => {
        const provider = providerOf(source);
        // Nobody is ever created by signing in; the Owner adds people.
        const person = !provider || source.action === 'create-user' ? undefined : await findPerson(db, { id: user.id, email: user.email });
        if (person && provider && isSignInAllowed(person, provider, user.emailVerified === true)) return undefined;
        if (provider === 'google') {
          // Google's email is not stored for someone we do not have, like a typed one.
          await db.transaction((tx) => recordAudit(tx, signInAudit(null, 'sign_in.google_refused', person?.id ?? UNKNOWN_ENTITY)));
        }
        return NOT_INVITED;
      },
    },
    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        // No provider is trusted blindly: Google must report the email as verified, and the
        // local account must be confirmed (emailVerified) before Google can be linked to it.
        trustedProviders: [],
        requireLocalEmailVerified: true,
        allowDifferentEmails: false,
        updateUserInfoOnLink: false,
      },
    },
    session: {
      // expiresAt is the idle deadline: activity moves it to 30 minutes ahead, at most once a minute.
      expiresIn: IDLE_TIMEOUT_SECONDS,
      updateAge: SESSION_REFRESH_SECONDS,
      cookieCache: { enabled: false },
      additionalFields: {
        mfaVerifiedAt: { type: 'date', required: false, input: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          // Every sign-in, by any method, ends here.
          before: async (session) => {
            const person = await findPerson(db, { id: session.userId });
            if (!isSignInAllowed(person, 'password', false)) {
              throw APIError.from('UNAUTHORIZED', BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD);
            }
            // "Do not remember me" would otherwise give a 24-hour session that activity never extends.
            return { data: { ...session, expiresAt: earlier(session.expiresAt, idleDeadline()) } };
          },
        },
        update: {
          before: (session) =>
            Promise.resolve(
              session.expiresAt ? { data: { ...session, expiresAt: earlier(session.expiresAt, idleDeadline()) } } : undefined,
            ),
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Also catches spellings of the path that disabledPaths might not match, and server calls.
        if (REFUSED_PATHS.has(ctx.path)) throw APIError.fromStatus('NOT_FOUND');
        if (ctx.path !== SIGN_IN_PATH) return;
        const email = emailFromBody(ctx.body);
        if (email && (await isPasswordLocked(db, { email }))) {
          await refusedSignIn(email, 'locked');
          throw APIError.from('TOO_MANY_REQUESTS', ACCOUNT_LOCKED);
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const created = ctx.context.newSession?.session;
        if (ctx.path === SIGN_IN_PATH) {
          const returned = ctx.context.returned;
          if (isAPIError(returned)) {
            // 401: wrong password, unknown email or deactivated person (same answer for all three).
            if (returned.statusCode === 401) await refusedSignIn(emailFromBody(ctx.body), 'wrong');
            return;
          }
          if (created) await auditNewSession(ctx, created, 'sign_in.password');
          return;
        }
        if (created && GOOGLE_SESSION_PATHS.has(ctx.path)) await auditNewSession(ctx, created, 'sign_in.google');
      }),
    },
    rateLimit: {
      // Off by default outside production; always on here, counted in the database.
      enabled: true,
      storage: 'database',
    },
    advanced: {
      database: { generateId: 'uuid' },
      ipAddress: ipAddressOptions(deps.trustedProxyRanges),
    },
    telemetry: { enabled: false },
    plugins: [twoFactor({ issuer: APP_NAME })],
  } satisfies BetterAuthOptions;
}

const signInAudit = (
  userId: string | null,
  action: AuditEntry['action'],
  entityId: string,
  details?: AuditEntry['details'],
): AuditEntry => ({ userId, action, entityType: 'user', entityId, ...(details ? { details } : {}) });

export function createAuth(deps: AuthDeps) {
  return betterAuth(authOptions(deps));
}

export type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

/** The app's sign-in, built on first use from `@argiva/config`. */
export function getAuth(): Auth {
  if (!instance) {
    const config = getConfig();
    instance = createAuth({
      db: getDb(),
      baseUrl: config.baseUrl,
      auth: requireAuthConfig(config),
      logLevel: config.logLevel,
      trustedProxyRanges: config.trustedProxyRanges,
    });
  }
  return instance;
}
