// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import { getConfig } from '@argiva/config';
import { accounts, auditLogs, getDb, rateLimits, sessions, users, type UserRole } from '@argiva/db';
import { betterAuth } from 'better-auth';
import { and, desc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IDLE_TIMEOUT_SECONDS } from './access';
import { authOptions, createAuth, getAuth, googleProviderOptions, type AuthDeps } from './auth';

const BASE = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';
const db = getDb(getConfig().databaseUrl);
const deps: AuthDeps = { db, baseUrl: BASE, auth: { secret: 'local-only-integration-secret-not-for-real-use' } };
const auth = createAuth(deps);

let counter = 0;
const unique = () => ++counter;
/** A fresh client address per call, so the per-address rate limit only applies where a test wants it. */
const nextIp = () => `10.20.${Math.floor(unique() / 250)}.${counter % 250}`;
const email = (label: string) => `${label}-${unique()}@example.test`;

type Handler = { handler: (request: Request) => Promise<Response> };

function request(
  target: Handler,
  path: string,
  init: { body?: unknown; ip?: string | undefined; cookie?: string; method?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = { origin: BASE, 'x-forwarded-for': init.ip ?? nextIp() };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  const method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  const body = init.body === undefined ? {} : { body: JSON.stringify(init.body) };
  return target.handler(new Request(`${BASE}/api/auth${path}`, { method, headers, ...body }));
}

const signIn = (address: string, password: string, ip?: string, target: Handler = auth) =>
  request(target, '/sign-in/email', { body: { email: address, password }, ip });

function sessionCookie(response: Response): string {
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0]!)
    .find((c) => c.startsWith('better-auth.session_token='));
  if (!cookie) throw new Error(`no session cookie (status ${response.status})`);
  return cookie;
}

async function addPerson(
  options: { active?: boolean; emailVerified?: boolean; password?: string | null; role?: UserRole } = {},
) {
  const [user] = await db
    .insert(users)
    .values({
      email: email('person'),
      name: 'Test Person',
      role: options.role ?? 'manager',
      active: options.active ?? true,
      emailVerified: options.emailVerified ?? false,
    })
    .returning();
  if (options.password !== null) {
    const context = await auth.$context;
    await db.insert(accounts).values({
      userId: user!.id,
      providerId: 'credential',
      accountId: user!.id,
      password: await context.password.hash(options.password ?? PASSWORD),
    });
  }
  return user!;
}

const sessionsOf = (userId: string) => db.select().from(sessions).where(eq(sessions.userId, userId));
const secondsFromNow = (date: Date) => (date.getTime() - Date.now()) / 1000;

beforeAll(async () => {
  // Fails here, before any test, if the library's schema check rejects our tables.
  const response = await request(auth, '/ok');
  expect(response.status).toBe(200);
});

afterAll(async () => {
  await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
});

describe('sign-up', () => {
  it('is refused over HTTP and creates nobody', async () => {
    const address = email('signup');
    const response = await request(auth, '/sign-up/email', {
      body: { email: address, password: PASSWORD, name: 'Stranger' },
    });
    expect(response.status).toBe(404);
    expect(await db.select().from(users).where(eq(users.email, address))).toHaveLength(0);
  });

  it('is refused when called on the server too', async () => {
    const address = email('signup-api');
    await expect(auth.api.signUpEmail({ body: { email: address, password: PASSWORD, name: 'Stranger' } })).rejects.toThrow();
    expect(await db.select().from(users).where(eq(users.email, address))).toHaveLength(0);
  });
});

describe('password sign-in', () => {
  it('signs in an added, active person, whatever the letter case of the email', async () => {
    const person = await addPerson();
    const response = await signIn(person.email.toUpperCase(), PASSWORD);
    expect(response.status).toBe(200);
    expect(sessionCookie(response)).toBeTruthy();
    const [session] = await sessionsOf(person.id);
    expect(secondsFromNow(session!.expiresAt)).toBeGreaterThan(IDLE_TIMEOUT_SECONDS - 60);
    expect(secondsFromNow(session!.expiresAt)).toBeLessThanOrEqual(IDLE_TIMEOUT_SECONDS);
  });

  it('refuses a deactivated person with the usual message and creates no session', async () => {
    const person = await addPerson({ active: false });
    const response = await signIn(person.email, PASSWORD);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'INVALID_EMAIL_OR_PASSWORD' });
    expect(await sessionsOf(person.id)).toHaveLength(0);
  });

  it('refuses an email nobody added', async () => {
    const response = await signIn(email('nobody'), PASSWORD);
    expect(response.status).toBe(401);
  });

  it('slows repeated attempts from one address (429), counted in the database', async () => {
    const person = await addPerson();
    const ip = nextIp();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) statuses.push((await signIn(person.email, 'wrong password!', ip)).status);
    expect(statuses).toEqual([401, 401, 401, 429]);
    const [row] = await db.select().from(rateLimits).where(eq(rateLimits.key, `${ip}|/sign-in/email`));
    expect(row?.count).toBe(3);
  });

  it('locks the account after 10 wrong passwords from any addresses, then unlocks when the time passes', async () => {
    const person = await addPerson();
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await signIn(person.email, 'wrong password!')).status).toBe(401);
    }
    const locked = await signIn(person.email, PASSWORD);
    expect(locked.status).toBe(429);
    expect(await locked.json()).toMatchObject({ code: 'ACCOUNT_LOCKED' });
    expect(await sessionsOf(person.id)).toHaveLength(0);

    // The lock is set and checked with the database clock, so measure it with that clock too.
    const [row] = await db
      .select({ seconds: sql<number>`extract(epoch from ${users.signInLockedUntil} - now())::float` })
      .from(users)
      .where(eq(users.id, person.id));
    expect(row!.seconds).toBeGreaterThan(14 * 60);
    expect(row!.seconds).toBeLessThanOrEqual(15 * 60);

    await db.update(users).set({ signInLockedUntil: sql`now() - interval '1 second'` }).where(eq(users.id, person.id));
    expect((await signIn(person.email, PASSWORD)).status).toBe(200);
    const [after] = await db.select().from(users).where(eq(users.id, person.id));
    expect(after!.failedSignInCount).toBe(0);
  });

  it('a correct password resets the count of wrong ones', async () => {
    const person = await addPerson();
    for (let attempt = 0; attempt < 9; attempt++) await signIn(person.email, 'wrong password!');
    expect((await signIn(person.email, PASSWORD)).status).toBe(200);
    expect((await signIn(person.email, 'wrong password!')).status).toBe(401);
    expect((await signIn(person.email, PASSWORD)).status).toBe(200);
  });
});

describe('idle sign-out after 30 minutes', () => {
  async function signedIn() {
    const person = await addPerson();
    const cookie = sessionCookie(await signIn(person.email, PASSWORD));
    const [session] = await sessionsOf(person.id);
    return { person, cookie, session: session! };
  }
  // Better Auth compares session times with the server's clock, not the database's.
  const setExpiry = (id: string, seconds: number) =>
    db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() + seconds * 1000) })
      .where(eq(sessions.id, id));
  const getSession = async (cookie: string) => (await request(auth, '/get-session', { cookie })).json() as Promise<unknown>;

  it('refuses and removes a session untouched for 30 minutes', async () => {
    const { cookie, session } = await signedIn();
    await setExpiry(session.id, -1);
    expect(await getSession(cookie)).toBeNull();
    expect(await db.select().from(sessions).where(eq(sessions.id, session.id))).toHaveLength(0);
  });

  it('extends a session in use back to 30 minutes', async () => {
    const { cookie, session } = await signedIn();
    await setExpiry(session.id, IDLE_TIMEOUT_SECONDS - 120); // last extended two minutes ago
    expect(await getSession(cookie)).toMatchObject({ session: { id: session.id } });
    const [row] = await db.select().from(sessions).where(eq(sessions.id, session.id));
    expect(secondsFromNow(row!.expiresAt)).toBeGreaterThan(IDLE_TIMEOUT_SECONDS - 10);
    expect(secondsFromNow(row!.expiresAt)).toBeLessThanOrEqual(IDLE_TIMEOUT_SECONDS);
  });

  it('writes at most once a minute', async () => {
    const { cookie, session } = await signedIn();
    await setExpiry(session.id, IDLE_TIMEOUT_SECONDS - 20);
    const [before] = await db.select().from(sessions).where(eq(sessions.id, session.id));
    await getSession(cookie);
    const [after] = await db.select().from(sessions).where(eq(sessions.id, session.id));
    expect(after!.expiresAt).toEqual(before!.expiresAt);
  });

  it('keeps "do not remember me" sessions to 30 minutes as well', async () => {
    const person = await addPerson();
    const response = await request(auth, '/sign-in/email', {
      body: { email: person.email, password: PASSWORD, rememberMe: false },
    });
    expect(response.status).toBe(200);
    const [session] = await sessionsOf(person.id);
    expect(secondsFromNow(session!.expiresAt)).toBeLessThanOrEqual(IDLE_TIMEOUT_SECONDS);
  });
});

describe('every password check counts towards the lock', () => {
  it('has no endpoint that checks a password without counting', async () => {
    const person = await addPerson();
    const cookie = sessionCookie(await signIn(person.email, PASSWORD));
    const response = await request(auth, '/verify-password', { cookie, body: { password: PASSWORD } });
    expect(response.status).toBe(404);
  });

  it('has no library change-password: it returns 404 (changeOwnPassword in password.ts replaces it)', async () => {
    const person = await addPerson();
    const cookie = sessionCookie(await signIn(person.email, PASSWORD));
    const response = await request(auth, '/change-password', {
      cookie,
      body: { currentPassword: PASSWORD, newPassword: 'another long password' },
    });
    expect(response.status).toBe(404);
  });
});

describe('people cannot remove or replace their own authenticator', () => {
  it('has no endpoint to set it up, turn it off, check codes, use email codes or make new backup codes', async () => {
    const person = await addPerson();
    const cookie = sessionCookie(await signIn(person.email, PASSWORD));
    for (const path of [
      '/two-factor/disable',
      '/two-factor/send-otp',
      '/two-factor/verify-otp',
      '/two-factor/generate-backup-codes',
      // Set-up and codes go through mfa.ts (startEnrolment, verifyCode, verifyBackupCode).
      '/two-factor/enable',
      '/two-factor/get-totp-uri',
      '/two-factor/verify-totp',
      '/two-factor/verify-backup-code',
    ]) {
      const response = await request(auth, path, { cookie, body: { password: PASSWORD, code: '000000' } });
      expect(response.status, path).toBe(404);
    }
  });
});

describe('a session with only the password cannot list sign-in methods or list or end sessions', () => {
  it('has no endpoint to list sign-in methods or to list or revoke sessions, and sign-out still works', async () => {
    const person = await addPerson();
    const other = sessionCookie(await signIn(person.email, PASSWORD));
    const cookie = sessionCookie(await signIn(person.email, PASSWORD));
    const otherToken = decodeURIComponent(other.slice(other.indexOf('=') + 1)).split('.')[0]!;
    const calls: [string, { method?: string; body?: unknown }][] = [
      ['/list-sessions', {}],
      ['/list-accounts', {}],
      ['/revoke-session', { body: { token: otherToken } }],
      ['/revoke-other-sessions', { method: 'POST' }],
      ['/revoke-sessions', { method: 'POST' }],
    ];
    const statuses: Record<string, number> = {};
    for (const [path, init] of calls) {
      for (const variant of [path, `${path}/`]) statuses[variant] = (await request(auth, variant, { ...init, cookie })).status;
    }
    expect(statuses).toEqual(Object.fromEntries(Object.keys(statuses).map((variant) => [variant, 404])));
    expect(await sessionsOf(person.id)).toHaveLength(2);

    expect((await request(auth, '/sign-out', { method: 'POST', cookie })).status).toBe(200);
    expect(await sessionsOf(person.id)).toHaveLength(1);
  });
});

describe('the reset-password link', () => {
  it('is refused and sends nobody anywhere: there are no reset emails', async () => {
    for (const path of ['/reset-password/made-up-token?callbackURL=%2Fadmin%2Fsign-in', '/reset-password/made-up-token']) {
      const response = await request(auth, path);
      expect(response.status, path).toBe(404);
      expect(response.headers.get('location'), path).toBeNull();
    }
  });
});

describe('fields people cannot set themselves', () => {
  it('has no endpoint to change your own profile or session', async () => {
    const person = await addPerson();
    const cookie = sessionCookie(await signIn(person.email, PASSWORD));
    for (const path of ['/update-user', '/update-session']) {
      const response = await request(auth, path, { cookie, body: { role: 'owner', active: true, mfaVerifiedAt: new Date() } });
      expect(response.status).toBe(404);
    }
  });

  it('rejects role, active and mustChangePassword even through the server API', async () => {
    const person = await addPerson({ role: 'support' });
    const cookie = sessionCookie(await signIn(person.email, PASSWORD));
    for (const field of ['role', 'active', 'mustChangePassword']) {
      const value = field === 'role' ? 'owner' : true;
      await expect(
        auth.api.updateUser({ headers: new Headers({ cookie }), body: { [field]: value } }),
      ).rejects.toMatchObject({ statusCode: 400 });
    }
    const [row] = await db.select().from(users).where(eq(users.id, person.id));
    expect(row).toMatchObject({ role: 'support', active: true, mustChangePassword: false });
  });
});

const auditOf = (entityId: string) =>
  db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId)).orderBy(auditLogs.createdAt);

describe('the audit log records password sign-ins', () => {
  it('records a success by the person, and a wrong password about them', async () => {
    const person = await addPerson();
    expect((await signIn(person.email, 'wrong password!')).status).toBe(401);
    expect((await signIn(person.email.toUpperCase(), PASSWORD)).status).toBe(200);
    const entries = await auditOf(person.id);
    expect(entries.map((e) => [e.action, e.userId])).toEqual([
      ['sign_in.password_failed', null],
      ['sign_in.password', person.id],
    ]);
    expect(entries[0]!.details).toEqual({ reason: 'wrong_password' });
    expect(JSON.stringify(entries)).not.toContain('wrong password!');
    expect(JSON.stringify(entries)).not.toContain(PASSWORD);
  });

  it('records an unknown email as "unknown", never the typed text (it may be a password)', async () => {
    const typed = `MySecretPass${unique()}`;
    const before = await db.select({ n: sql<number>`count(*)::int` }).from(auditLogs).where(eq(auditLogs.entityId, 'unknown'));
    expect((await signIn(typed, PASSWORD)).status).toBeGreaterThanOrEqual(400);
    expect((await signIn(`${typed}@example.test`, PASSWORD)).status).toBe(401);
    const after = await db.select({ n: sql<number>`count(*)::int` }).from(auditLogs).where(eq(auditLogs.entityId, 'unknown'));
    expect(after[0]!.n).toBeGreaterThan(before[0]!.n);
    const [latest] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, 'unknown')).orderBy(desc(auditLogs.createdAt)).limit(1);
    expect(latest).toMatchObject({ action: 'sign_in.password_failed', userId: null, entityType: 'user' });
    expect(JSON.stringify(await db.select().from(auditLogs))).not.toContain(typed);
  });

  it('records a deactivated person and a locked account as failures', async () => {
    const inactive = await addPerson({ active: false });
    expect((await signIn(inactive.email, PASSWORD)).status).toBe(401);
    expect((await auditOf(inactive.id)).map((e) => e.action)).toEqual(['sign_in.password_failed']);

    const locked = await addPerson();
    await db.update(users).set({ signInLockedUntil: sql`now() + interval '10 minutes'` }).where(eq(users.id, locked.id));
    expect((await signIn(locked.email, PASSWORD)).status).toBe(429);
    const [entry] = await auditOf(locked.id);
    expect(entry).toMatchObject({ action: 'sign_in.password_failed', details: { reason: 'locked' } });
  });

  describe('when the audit entry cannot be written', () => {
    beforeAll(async () => {
      await db.execute(sql`create table if not exists test_audit_failures (match text primary key)`);
      await db.execute(sql`
        create or replace function test_refuse_audit() returns trigger language plpgsql as $$
        begin
          if exists (select 1 from test_audit_failures where match = new.entity_id) then
            raise exception 'audit write refused by the test';
          end if;
          return new;
        end $$`);
      await db.execute(sql`drop trigger if exists test_refuse_audit on audit_logs`);
      await db.execute(sql`create trigger test_refuse_audit before insert on audit_logs for each row execute function test_refuse_audit()`);
    });
    afterAll(async () => {
      await db.execute(sql`drop trigger if exists test_refuse_audit on audit_logs`);
    });

    it('a right password does not sign in: no usable session, and the cookie is cleared', async () => {
      const person = await addPerson();
      await db.execute(sql`insert into test_audit_failures (match) values (${person.id})`);
      const response = await signIn(person.email, PASSWORD);
      expect(response.status).toBe(500);
      expect(await response.text()).not.toMatch(/audit|refused by the test|sql/i);
      expect(await sessionsOf(person.id)).toHaveLength(0);
      const cookies = response.headers.getSetCookie().filter((c) => c.startsWith('better-auth.session_token='));
      expect(cookies.at(-1)).toMatch(/^better-auth\.session_token=;/);
    });

    it('a wrong password is still refused and still counted', async () => {
      const person = await addPerson();
      await db.execute(sql`insert into test_audit_failures (match) values (${person.id})`);
      const response = await signIn(person.email, 'wrong password!');
      expect(response.status).toBeGreaterThanOrEqual(400);
      const [row] = await db.select().from(users).where(eq(users.id, person.id));
      expect(row!.failedSignInCount).toBe(1);
    });
  });
});

describe('Google sign-in (with a stand-in for Google)', () => {
  const google = { clientId: 'stand-in-client.local', clientSecret: 'stand-in-not-a-secret' };

  /** The real settings, except that Google's token check and profile come from the test. */
  function withGoogle(
    profile: { email: string; email_verified: boolean; sub?: string },
    extra: Partial<Parameters<typeof betterAuth>[0]> = {},
  ) {
    const options = authOptions({ ...deps, auth: { ...deps.auth, google } });
    const sub = profile.sub ?? `google-${unique()}`;
    return betterAuth({
      ...options,
      ...extra,
      socialProviders: {
        google: {
          ...googleProviderOptions(google),
          disableIdTokenSignIn: false,
          verifyIdToken: () => Promise.resolve(true),
          getUserInfo: () =>
            Promise.resolve({
              user: { name: 'Google Name', email: profile.email, emailVerified: profile.email_verified },
              // The account key comes from the raw profile's `sub`, as with the real Google.
              data: { sub, ...profile } as never,
            }),
        },
      },
    });
  }
  const googleSignIn = (target: Handler) =>
    request(target, '/sign-in/social', { body: { provider: 'google', idToken: { token: 'stand-in-token' } } });

  it('refuses an email nobody added and creates nobody', async () => {
    const address = email('uninvited');
    const response = await googleSignIn(withGoogle({ email: address, email_verified: true }));
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(await db.select().from(users).where(eq(users.email, address))).toHaveLength(0);
  });

  it('the invite hook itself refuses a Google identity for an email nobody added', async () => {
    const options = authOptions({ ...deps, auth: { ...deps.auth, google } });
    const result = await options.user.validateUserInfo(
      {
        user: { email: email('uninvited-hook'), emailVerified: true },
        source: { action: 'create-user', method: 'oauth', oauth: { providerId: 'google' } },
      },
    );
    expect(result).toMatchObject({ error: 'not_invited' });
  });

  it('signs in an added, active person whose email Google has verified, and links Google', async () => {
    const person = await addPerson({ emailVerified: true });
    const response = await googleSignIn(withGoogle({ email: person.email, email_verified: true, sub: 'g-linked' }));
    expect(response.status).toBe(200);
    expect(await sessionsOf(person.id)).toHaveLength(1);
    const linked = await db.select().from(accounts).where(eq(accounts.userId, person.id));
    expect(linked.map((a) => a.providerId).sort()).toEqual(['credential', 'google']);
    expect((await auditOf(person.id)).map((e) => [e.action, e.userId])).toEqual([['sign_in.google', person.id]]);
  });

  it('stores Google tokens encrypted', async () => {
    const person = await addPerson({ emailVerified: true });
    const target = withGoogle({ email: person.email, email_verified: true });
    const response = await request(target, '/sign-in/social', {
      body: { provider: 'google', idToken: { token: 'stand-in-token', accessToken: 'plain-access-token' } },
    });
    expect(response.status).toBe(200);
    const [account] = await db.select().from(accounts).where(and(eq(accounts.providerId, 'google'), eq(accounts.userId, person.id)));
    expect(account!.accessToken).toBeTruthy();
    expect(account!.accessToken).not.toContain('plain-access-token');
  });

  it('refuses when Google has not verified the email', async () => {
    const person = await addPerson({ emailVerified: true });
    const response = await googleSignIn(withGoogle({ email: person.email, email_verified: false }));
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(await sessionsOf(person.id)).toHaveLength(0);
  });

  it('refuses a deactivated person (the invite hook, before linking)', async () => {
    const person = await addPerson({ emailVerified: true, active: false });
    const response = await googleSignIn(withGoogle({ email: person.email, email_verified: true }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'not_invited' });
    expect(await db.select().from(accounts).where(eq(accounts.userId, person.id))).toHaveLength(1);
    expect(await sessionsOf(person.id)).toHaveLength(0);
    expect((await auditOf(person.id)).map((e) => [e.action, e.userId])).toEqual([['sign_in.google_refused', null]]);
  });

  it('refuses a deactivated person who already linked Google (the invite hook, on sign-in)', async () => {
    const person = await addPerson({ emailVerified: true });
    const target = withGoogle({ email: person.email, email_verified: true, sub: `g-${unique()}` });
    expect((await googleSignIn(target)).status).toBe(200);
    await db.update(users).set({ active: false }).where(eq(users.id, person.id));
    await db.delete(sessions).where(eq(sessions.userId, person.id));
    const refused = await googleSignIn(target);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: 'not_invited' });
    expect(await sessionsOf(person.id)).toHaveLength(0);
  });

  it('does not link Google to an account whose email has not been confirmed locally', async () => {
    const person = await addPerson({ emailVerified: false });
    const response = await googleSignIn(withGoogle({ email: person.email, email_verified: true }));
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(await db.select().from(accounts).where(eq(accounts.userId, person.id))).toHaveLength(1);
  });

  it('a link that loses a race reports a plain failure, without database details', async () => {
    const person = await addPerson({ emailVerified: true });
    const options = authOptions({ ...deps, auth: { ...deps.auth, google } });
    const target = withGoogle(
      { email: person.email, email_verified: true },
      {
        logger: { disabled: true },
        databaseHooks: {
          ...options.databaseHooks,
          account: {
            create: {
              // Another request links the same Google identity first.
              before: async (account) => {
                await db.insert(accounts).values({
                  userId: account.userId,
                  providerId: account.providerId,
                  accountId: account.accountId,
                });
              },
            },
          },
        },
      },
    );
    const response = await googleSignIn(target);
    expect(response.status).toBe(401);
    const body = await response.text();
    expect(body).not.toMatch(/duplicate|unique|constraint|accounts_|insert|sql/i);
    expect(await sessionsOf(person.id)).toHaveLength(0);
  });

  it('the real settings refuse Google ID-token sign-in (only the redirect flow is used)', async () => {
    const target = betterAuth({ ...authOptions({ ...deps, auth: { ...deps.auth, google } }), logger: { disabled: true } });
    const response = await googleSignIn(target);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'ID_TOKEN_NOT_SUPPORTED' });
  });

  it('the real settings send people to Google to choose an account', async () => {
    const target = createAuth({ ...deps, auth: { ...deps.auth, google } });
    const response = await request(target, '/sign-in/social', { body: { provider: 'google', disableRedirect: true } });
    expect(response.status).toBe(200);
    const { url } = (await response.json()) as { url: string };
    expect(new URL(url).searchParams.get('prompt')).toBe('select_account');
  });

  it('has no Google sign-in when Google is not configured', async () => {
    const response = await googleSignIn(auth);
    expect(response.status).toBe(404);
  });
});

describe('a Google sign-in that fails lands on our sign-in screen', () => {
  const google = { clientId: 'stand-in-client.local', clientSecret: 'stand-in-not-a-secret' };
  const target = () => createAuth({ ...deps, auth: { ...deps.auth, google } });

  it('when the answer from Google cannot be matched to a sign-in', async () => {
    const response = await request(target(), '/callback/google?code=anything');
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('location')!);
    expect(location.pathname).toBe('/admin/sign-in');
    expect(location.searchParams.get('problem')).toBe('google');
  });

  it('when the person cancels at Google', async () => {
    const instance = target();
    const started = await request(instance, '/sign-in/social', {
      body: { provider: 'google', callbackURL: '/admin', errorCallbackURL: '/admin/sign-in?problem=google' },
    });
    const { url } = (await started.json()) as { url: string };
    const state = new URL(url).searchParams.get('state')!;
    const cookie = started.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const response = await request(instance, `/callback/google?error=access_denied&state=${state}`, { cookie });
    const location = new URL(response.headers.get('location')!, deps.baseUrl);
    expect(location.pathname).toBe('/admin/sign-in');
    expect(location.searchParams.get('problem')).toBe('google');
  });
});

describe('getAuth', () => {
  it('builds one instance from the configuration', () => {
    expect(getAuth()).toBe(getAuth());
  });
});
