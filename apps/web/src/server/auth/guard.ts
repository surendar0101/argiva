import { getDb, sessions, twoFactors, users } from '@argiva/db';
import { can, type AdminAction, type AdminRole } from '@argiva/domain';
import { isAPIError } from 'better-auth/api';
import { parseSetCookieHeader, toCookieOptions } from 'better-auth/cookies';
import { and, eq, sql } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { getAuth, type Auth } from './auth';

/** The signed-in person, as pages and actions see them. Only `requireAdmin` hands one out. */
export type Viewer = { id: string; name: string; email: string; role: AdminRole };

/**
 * What to do with a request:
 * - `allow`: go ahead;
 * - `sign_in`: no usable session (none, run out, or the person was deactivated);
 * - `change_password`: the temporary password must be changed first;
 * - `enrol_code`: an authenticator must be set up first;
 * - `enter_code`: this session has not passed the authenticator step;
 * - `forbidden`: signed in, but the role may not do this.
 */
export type AccessOutcome = 'allow' | 'sign_in' | 'change_password' | 'enrol_code' | 'enter_code' | 'forbidden';

/** Everything the decision needs, read from the database for the current request. */
export interface AccessState {
  now: Date;
  session: { userId: string; expiresAt: Date; mfaVerifiedAt: Date | null } | null;
  user: {
    id: string;
    /** Any stored role; only the admin roles can be allowed. */
    role: string;
    active: boolean;
    mustChangePassword: boolean;
    /** An authenticator is set up (its first code was confirmed). */
    authenticatorEnrolled: boolean;
  } | null;
}

export class AdminAccessError extends Error {
  readonly outcome: Exclude<AccessOutcome, 'allow'>;
  constructor(outcome: Exclude<AccessOutcome, 'allow'>) {
    super(`Admin access refused: ${outcome}`);
    this.name = 'AdminAccessError';
    this.outcome = outcome;
  }
}

/** Roles that must pass the authenticator step whatever the sign-in method. */
const CODE_REQUIRED_ROLES: ReadonlySet<string> = new Set<AdminRole>(['owner', 'manager']);
/** Roles that can use the admin at all. A Set, so "toString" and friends never match. */
const ADMIN_ROLES: ReadonlySet<string> = new Set<AdminRole>(['owner', 'manager', 'catalog_editor']);

const isAdminRole = (role: string): role is AdminRole => ADMIN_ROLES.has(role);
const isValidDate = (value: unknown): value is Date => value instanceof Date && !Number.isNaN(value.getTime());

/**
 * The access rule, checked in this order: session, active, password change, code, permission.
 * Anything missing or unexpected refuses.
 */
export function evaluateAccess(state: AccessState, action: AdminAction): AccessOutcome {
  const { session, user, now } = state;
  if (!session || !user || session.userId !== user.id) return 'sign_in';
  if (!isValidDate(session.expiresAt) || !(session.expiresAt > now)) return 'sign_in';
  if (user.active !== true) return 'sign_in';
  if (user.mustChangePassword !== false) return 'change_password';

  const enrolled = user.authenticatorEnrolled === true;
  if (CODE_REQUIRED_ROLES.has(user.role) || enrolled) {
    if (!enrolled) return 'enrol_code';
    // Only our own code check sets this; the library's trust-device cookie and sign-in challenge never count.
    if (!isValidDate(session.mfaVerifiedAt)) return 'enter_code';
  }

  if (!isAdminRole(user.role) || !can(user.role, action)) return 'forbidden';
  return 'allow';
}

export interface GuardDeps {
  auth: Auth;
  db: ReturnType<typeof getDb>;
}

export interface AdminAccess {
  outcome: AccessOutcome;
  /** Set only when the outcome is `allow`. */
  viewer: Viewer | null;
  /** The current session's token, for the code step (`verifyCode`); null without a session. */
  sessionToken: string | null;
  /** Set-Cookie headers from the session read (the refreshed or removed session cookie). */
  responseHeaders: Headers;
}

/** The session, person and token as read for this request; no decision yet. */
export interface AccessRead {
  state: Omit<AccessState, 'now'>;
  person: { name: string; email: string } | null;
  sessionToken: string | null;
  /** Set-Cookie headers from the session read (the refreshed or removed session cookie). */
  responseHeaders: Headers;
}

const noSession = (responseHeaders: Headers): AccessRead => ({
  state: { session: null, user: null },
  person: null,
  sessionToken: null,
  responseHeaders,
});

/**
 * Reads the session from the request (which also moves the 30-minute idle deadline, at most once a
 * minute) and then the person, role and code state from the database, never the client.
 */
export async function readAccess(deps: GuardDeps, requestHeaders: Headers): Promise<AccessRead> {
  let result: Awaited<ReturnType<typeof readSession>>;
  try {
    result = await readSession(deps.auth, requestHeaders);
  } catch (error) {
    // The library refuses a session it cannot use (for example one deleted mid-request).
    if (isAPIError(error) && error.statusCode === 401) return noSession(new Headers());
    throw error;
  }
  const responseHeaders = result.headers;
  const token = result.response?.session.token;
  if (!token) return noSession(responseHeaders);

  const [row] = await deps.db
    .select({
      userId: sessions.userId,
      expiresAt: sessions.expiresAt,
      mfaVerifiedAt: sessions.mfaVerifiedAt,
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      active: users.active,
      mustChangePassword: users.mustChangePassword,
      authenticatorEnrolled: sql<boolean>`exists (select 1 from ${twoFactors} where ${and(
        eq(twoFactors.userId, users.id),
        eq(twoFactors.verified, true),
      )})`,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.token, token))
    .limit(1);
  if (!row) return { ...noSession(responseHeaders), sessionToken: token };

  return {
    state: {
      session: { userId: row.userId, expiresAt: row.expiresAt, mfaVerifiedAt: row.mfaVerifiedAt },
      user: {
        id: row.id,
        role: row.role,
        active: row.active,
        mustChangePassword: row.mustChangePassword,
        authenticatorEnrolled: row.authenticatorEnrolled,
      },
    },
    person: { name: row.name, email: row.email },
    sessionToken: token,
    responseHeaders,
  };
}

/** The decision for one action, at the time it is asked. */
export function decideAccess(read: AccessRead, action: AdminAction): Omit<AdminAccess, 'responseHeaders'> {
  const { state, person, sessionToken } = read;
  const outcome = evaluateAccess({ ...state, now: new Date() }, action);
  if (outcome === 'sign_in') return { outcome, viewer: null, sessionToken: null };
  if (outcome !== 'allow') return { outcome, viewer: null, sessionToken };
  // evaluateAccess allowed, so the person exists and the role is an admin role; checked again for the type.
  const { user } = state;
  if (!user || !person || !isAdminRole(user.role)) return { outcome: 'forbidden', viewer: null, sessionToken };
  const viewer: Viewer = { id: user.id, name: person.name, email: person.email, role: user.role };
  return { outcome, viewer, sessionToken };
}

/** Reads and decides, fresh every time. */
export async function checkAdminAccess(deps: GuardDeps, requestHeaders: Headers, action: AdminAction): Promise<AdminAccess> {
  const read = await readAccess(deps, requestHeaders);
  return { ...decideAccess(read, action), responseHeaders: read.responseHeaders };
}

function readSession(auth: Auth, requestHeaders: Headers) {
  return auth.api.getSession({ headers: requestHeaders, returnHeaders: true });
}

/** Start of Next's ReadonlyRequestCookiesError message (next/dist/server/web/spec-extension/adapters/request-cookies). */
const NEXT_READ_ONLY_COOKIES = 'Cookies can only be modified in a Server Action or Route Handler';

/**
 * Passes the session cookie the library refreshed (or removed) on to the browser. Next allows this
 * in server actions and route handlers; while a page renders it refuses, and the cookie keeps its
 * earlier lifetime (the database deadline is still moved).
 */
export async function forwardCookies(responseHeaders: Headers): Promise<void> {
  const setCookie = responseHeaders.get('set-cookie');
  if (!setCookie) return;
  const store = await cookies();
  for (const [name, value] of parseSetCookieHeader(setCookie)) {
    if (!name) continue;
    try {
      store.set(name, value.value, toCookieOptions(value));
    } catch (error) {
      // Rendering a page: Next makes cookies read-only. Anything else is a real failure.
      if (error instanceof Error && error.message.startsWith(NEXT_READ_ONLY_COOKIES)) return;
      throw error;
    }
  }
}

/**
 * The current request's read, shared within one page render so a frame and its page read once.
 * React's `cache` lasts for one server render and does nothing in server actions and route
 * handlers, so those keep reading fresh. Only the read is remembered, never a decision. A failed
 * read stays failed for that render. No arguments on purpose: `cache` compares them by identity.
 */
const readRequestAccess = cache(async (): Promise<AccessRead> => readAccess({ auth: getAuth(), db: getDb() }, await headers()));

export interface AccessOptions {
  /**
   * Set no cookie, refreshed or removed, unless the person is fully signed in (`allow` or
   * `forbidden`), see `openAdminSave`. Changes nothing about who is let in.
   */
  cookieOnlyWhenSignedIn?: boolean;
}

/** The access decision for the current request, for pages that send people to sign-in or the code step. */
export async function getAdminAccess(action: AdminAction, options: AccessOptions = {}): Promise<Omit<AdminAccess, 'responseHeaders'>> {
  const read = await readRequestAccess();
  const access = decideAccess(read, action);
  const signedIn = access.outcome === 'allow' || access.outcome === 'forbidden';
  if (signedIn || !options.cookieOnlyWhenSignedIn) await forwardCookies(read.responseHeaders);
  return access;
}

/**
 * The viewer and the token of the session the server itself read from the request cookie, for
 * services that check the session again inside their own transaction (photo uploads). The token
 * never comes from the browser in any other way.
 */
export interface AdminSession {
  viewer: Viewer;
  sessionToken: string;
}

/** As `requireAdmin`, with the session's token. Throws `AdminAccessError` when access is refused. */
export async function requireAdminSession(action: AdminAction): Promise<AdminSession> {
  const { outcome, viewer, sessionToken } = await getAdminAccess(action);
  if (outcome !== 'allow' || !viewer || !sessionToken) throw new AdminAccessError(outcome === 'allow' ? 'forbidden' : outcome);
  return { viewer, sessionToken };
}

/**
 * The only way pages and server actions get a viewer. Call it first, before reading or changing
 * anything. Throws `AdminAccessError` with the outcome when access is refused.
 */
export async function requireAdmin(action: AdminAction, options?: AccessOptions): Promise<Viewer> {
  const { outcome, viewer } = await getAdminAccess(action, options);
  if (outcome !== 'allow' || !viewer) throw new AdminAccessError(outcome === 'allow' ? 'forbidden' : outcome);
  return viewer;
}
