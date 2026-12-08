// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import { accounts, auditLogs, closeDb, getDb, sessions, twoFactors, users, type UserRole } from '@argiva/db';
import { createOTP } from '@better-auth/utils/otp';
import { symmetricDecrypt } from 'better-auth/crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getAuth } from './auth';
import { checkAdminAccess } from './guard';
import { CODE_LOCK_SECONDS, CODE_LOCK_THRESHOLD, startEnrolment, verifyBackupCode, verifyCode } from './mfa';

const BASE = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';
const db = getDb();
const auth = getAuth();
const deps = { auth, db };

let counter = 0;
const unique = () => ++counter;
const nextIp = () => `10.60.${Math.floor(unique() / 250)}.${counter % 250}`;

function request(path: string, init: { body?: unknown; cookie?: string | undefined } = {}): Promise<Response> {
  const headers: Record<string, string> = { origin: BASE, 'x-forwarded-for': nextIp() };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  return auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: init.body === undefined ? 'GET' : 'POST',
      headers,
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    }),
  );
}

function sessionCookie(response: Response): string {
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0]!)
    .find((c) => c.startsWith('better-auth.session_token=') && c !== 'better-auth.session_token=');
  if (!cookie) throw new Error(`no session cookie (status ${response.status})`);
  return cookie;
}

async function addPerson(role: UserRole = 'owner') {
  const [user] = await db
    .insert(users)
    .values({ email: `mfa-${unique()}@example.test`, name: 'Code Person', role })
    .returning();
  const context = await auth.$context;
  await db.insert(accounts).values({
    userId: user!.id,
    providerId: 'credential',
    accountId: user!.id,
    password: await context.password.hash(PASSWORD),
  });
  return user!;
}

async function signIn(email: string) {
  const response = await request('/sign-in/email', { body: { email, password: PASSWORD } });
  expect(response.status).toBe(200);
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.twoFactorRedirect).toBeUndefined();
  const cookie = sessionCookie(response);
  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.token, decodeURIComponent(cookie.split('=')[1]!).split('.')[0]!));
  return { cookie, token: session!.token, sessionId: session!.id };
}

const access = (cookie: string, action: Parameters<typeof checkAdminAccess>[2] = 'pricing.view') =>
  checkAdminAccess(deps, new Headers({ cookie }), action);

async function secretOf(userId: string): Promise<string> {
  const [row] = await db.select().from(twoFactors).where(eq(twoFactors.userId, userId));
  return symmetricDecrypt({ key: (await auth.$context).secretConfig, data: row!.secret });
}
const currentCode = async (userId: string) => createOTP(await secretOf(userId)).totp();

/** A six-digit code that is not accepted now (outside the one-step window either side). */
async function wrongCode(userId: string): Promise<string> {
  const otp = createOTP(await secretOf(userId));
  const step = Math.floor(Date.now() / 30_000);
  const near = new Set(await Promise.all([step - 2, step - 1, step, step + 1, step + 2].map((c) => otp.hotp(c))));
  for (let n = 0; ; n++) {
    const candidate = String(n).padStart(6, '0');
    if (!near.has(candidate)) return candidate;
  }
}

/** Owner signs in with a password and sets up an authenticator; returns its backup codes. */
async function enrolled(role: UserRole = 'owner') {
  const person = await addPerson(role);
  const signedIn = await signIn(person.email);
  const started = await startEnrolment(signedIn.token, PASSWORD);
  if (!started.ok) throw new Error(`enrolment refused: ${started.reason}`);
  const { backupCodes } = started;
  expect(await verifyCode(signedIn.token, await currentCode(person.id))).toEqual({ ok: true });
  return { person, ...signedIn, backupCodes };
}

const factorRow = async (userId: string) => (await db.select().from(twoFactors).where(eq(twoFactors.userId, userId)))[0]!;
const sessionRow = async (id: string) => (await db.select().from(sessions).where(eq(sessions.id, id)))[0];

beforeAll(async () => {
  expect((await request('/ok')).status).toBe(200);
});

afterAll(async () => {
  await closeDb();
});

describe('setting up an authenticator', () => {
  it('issues ten single-use backup codes and needs the first code to finish', async () => {
    const person = await addPerson('owner');
    const { cookie, token, sessionId } = await signIn(person.email);
    expect((await access(cookie)).outcome).toBe('enrol_code');

    const body = await startEnrolment(token, PASSWORD);
    if (!body.ok) throw new Error(body.reason);
    expect(body.totpURI).toMatch(/^otpauth:\/\/totp\/ARGIVA%20Silvers:/);
    expect(new URL(body.totpURI).searchParams.get('secret')).toBe(body.manualKey);
    expect(body.backupCodes).toHaveLength(10);
    expect(new Set(body.backupCodes).size).toBe(10);
    // Not set up until a code is confirmed.
    expect((await access(cookie)).outcome).toBe('enrol_code');

    expect(await verifyCode(token, await wrongCode(person.id))).toEqual({ ok: false, reason: 'invalid_code' });
    expect((await factorRow(person.id)).failedVerificationCount).toBe(1);
    expect((await access(cookie)).outcome).toBe('enrol_code');
    // Backup codes do not finish a set-up.
    expect(await verifyBackupCode(token, body.backupCodes[0]!)).toEqual({ ok: false, reason: 'not_enrolled' });

    expect(await verifyCode(token, await currentCode(person.id))).toEqual({ ok: true });
    const factor = await factorRow(person.id);
    expect(factor.verified).toBe(true);
    expect(factor.failedVerificationCount).toBe(0);
    expect((await sessionRow(sessionId))!.mfaVerifiedAt).toBeInstanceOf(Date);
    // The plugin's own flag stays off, so its sign-in challenge never replaces our step.
    const [user] = await db.select().from(users).where(eq(users.id, person.id));
    expect(user!.twoFactorEnabled).toBe(false);

    const allowed = await access(cookie, 'staff.manage');
    expect(allowed.outcome).toBe('allow');
    expect(allowed.viewer).toEqual({ id: person.id, name: 'Code Person', email: person.email, role: 'owner' });
  });

  it('cannot be replaced once set up', async () => {
    const { person, token } = await enrolled();
    const before = await factorRow(person.id);
    expect(await startEnrolment(token, PASSWORD)).toEqual({ ok: false, reason: 'already_enrolled' });
    const after = await factorRow(person.id);
    expect(after.secret).toBe(before.secret);
    expect(after.backupCodes).toBe(before.backupCodes);
    expect(after.verified).toBe(true);

    // The Owner's reset deletes the row; then a new one can be set up.
    await db.delete(twoFactors).where(eq(twoFactors.userId, person.id));
    expect((await startEnrolment(token, PASSWORD)).ok).toBe(true);
  });

  it('can be restarted before the first code: the earlier secret stops working', async () => {
    const person = await addPerson('manager');
    const { token } = await signIn(person.email);
    expect((await startEnrolment(token, PASSWORD)).ok).toBe(true);
    const first = await secretOf(person.id);
    const restarted = await startEnrolment(token, PASSWORD);
    expect(restarted.ok).toBe(true);
    expect(await secretOf(person.id)).not.toBe(first);
    expect(await db.select().from(twoFactors).where(eq(twoFactors.userId, person.id))).toHaveLength(1);
    expect(await verifyCode(token, await createOTP(first).totp())).toEqual({ ok: false, reason: 'invalid_code' });
    expect(await verifyCode(token, await currentCode(person.id))).toEqual({ ok: true });
  });

  it('needs the right password; wrong ones count towards the password lock', async () => {
    const person = await addPerson('owner');
    const { token } = await signIn(person.email);
    for (let attempt = 0; attempt < 9; attempt++) {
      expect(await startEnrolment(token, 'wrong password!')).toEqual({ ok: false, reason: 'wrong_password' });
    }
    expect((await db.select().from(users).where(eq(users.id, person.id)))[0]!.failedSignInCount).toBe(9);
    expect(await startEnrolment(token, 'wrong password!')).toEqual({ ok: false, reason: 'wrong_password' });
    expect(await startEnrolment(token, PASSWORD)).toEqual({ ok: false, reason: 'password_locked' });
    expect(await db.select().from(twoFactors).where(eq(twoFactors.userId, person.id))).toHaveLength(0);
  });

  it('evaluates at most 10 wrong passwords at once, then refuses even the right one', async () => {
    const person = await addPerson('owner');
    const { token } = await signIn(person.email);
    const results = await Promise.all(Array.from({ length: 60 }, () => startEnrolment(token, 'wrong password!')));
    expect(results.filter((r) => !r.ok && r.reason === 'wrong_password')).toHaveLength(10);
    expect(results.filter((r) => !r.ok && r.reason === 'password_locked')).toHaveLength(50);
    const [row] = await db
      .select({ seconds: sql<number>`extract(epoch from ${users.signInLockedUntil} - now())::float` })
      .from(users)
      .where(eq(users.id, person.id));
    expect(row!.seconds).toBeGreaterThan(14 * 60);
    expect(await startEnrolment(token, PASSWORD)).toEqual({ ok: false, reason: 'password_locked' });
    expect(await db.select().from(twoFactors).where(eq(twoFactors.userId, person.id))).toHaveLength(0);
  });

  it('a right password sent with many wrong ones never lets more than 10 wrong ones in a row through', async () => {
    const person = await addPerson('owner');
    const { token } = await signIn(person.email);
    const attempts = [...Array.from({ length: 60 }, () => 'wrong password!'), PASSWORD];
    const results = await Promise.all(attempts.map((password) => startEnrolment(token, password)));
    const right = results.at(-1)!;
    const wrongEvaluated = results.filter((r) => !r.ok && r.reason === 'wrong_password').length;
    // The right one may only succeed if it was checked before the 10th wrong one, which clears the count.
    if (right.ok) expect(wrongEvaluated).toBeLessThanOrEqual(19);
    else {
      expect(right).toEqual({ ok: false, reason: 'password_locked' });
      expect(wrongEvaluated).toBe(10);
      expect(await db.select().from(twoFactors).where(eq(twoFactors.userId, person.id))).toHaveLength(0);
    }
  });

  it('refuses without a usable session, or before the temporary password is changed', async () => {
    expect(await startEnrolment('no-such-token', PASSWORD)).toEqual({ ok: false, reason: 'no_session' });
    const person = await addPerson('owner');
    const { token } = await signIn(person.email);
    await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, person.id));
    expect(await startEnrolment(token, PASSWORD)).toEqual({ ok: false, reason: 'change_password' });
    await db.update(users).set({ mustChangePassword: false, active: false }).where(eq(users.id, person.id));
    expect(await startEnrolment(token, PASSWORD)).toEqual({ ok: false, reason: 'no_session' });
  });

  it('the library set-up endpoints are not reachable, even while a set-up is unconfirmed', async () => {
    const person = await addPerson('owner');
    const { cookie, token } = await signIn(person.email);
    expect((await startEnrolment(token, PASSWORD)).ok).toBe(true);
    const secret = (await factorRow(person.id)).secret;
    for (const path of ['/two-factor/enable', '/two-factor/get-totp-uri']) {
      for (const variant of [path, `${path}/`, path.toUpperCase()]) {
        const response = await request(variant, { cookie, body: { password: PASSWORD } });
        expect(response.status, variant).toBe(404);
        expect(await response.text()).not.toContain('otpauth');
      }
    }
    const headers = new Headers({ cookie });
    await expect(auth.api.enableTwoFactor({ headers, body: { password: PASSWORD } })).rejects.toMatchObject({ statusCode: 404 });
    await expect(auth.api.getTOTPURI({ headers, body: { password: PASSWORD } })).rejects.toMatchObject({ statusCode: 404 });
    expect((await factorRow(person.id)).secret).toBe(secret);
  });

  it('two first set-ups at once leave one row whose secret works', async () => {
    for (let round = 0; round < 5; round++) {
      const person = await addPerson('owner');
      const sessionsFor = await Promise.all([signIn(person.email), signIn(person.email), signIn(person.email)]);
      const results = await Promise.all(sessionsFor.map((s) => startEnrolment(s.token, PASSWORD)));
      expect(results.every((r) => r.ok)).toBe(true);
      const rows = await db.select().from(twoFactors).where(eq(twoFactors.userId, person.id));
      expect(rows).toHaveLength(1);
      const stored = await secretOf(person.id);
      // The stored secret is one that a caller was shown.
      expect(results.map((r) => (r.ok ? r.manualKey : ''))).toContain(new URL(createOTP(stored).url('x', 'y')).searchParams.get('secret'));
      expect(await verifyCode(sessionsFor[0].token, await createOTP(stored).totp())).toEqual({ ok: true });
    }
  });

  it('many set-ups, wrong passwords and codes at once all finish (no deadlock, no pool hang)', async () => {
    const person = await addPerson('owner');
    const sessionsFor = await Promise.all(Array.from({ length: 4 }, () => signIn(person.email)));
    expect((await startEnrolment(sessionsFor[0]!.token, PASSWORD)).ok).toBe(true);
    const code = await currentCode(person.id);
    const calls: Promise<unknown>[] = [];
    for (let i = 0; i < 40; i++) {
      const token = sessionsFor[i % sessionsFor.length]!.token;
      calls.push(
        i % 4 === 0 ? verifyCode(token, code) : startEnrolment(token, i % 4 === 1 ? 'wrong password!' : PASSWORD),
      );
    }
    const started = Date.now();
    await Promise.all(calls);
    expect(Date.now() - started).toBeLessThan(20_000);
    expect(await db.select().from(twoFactors).where(eq(twoFactors.userId, person.id))).toHaveLength(1);
  });

  it('a restart that waits behind a confirmation in progress is refused once it commits', async () => {
    const person = await addPerson('owner');
    const victim = await signIn(person.email);
    const other = await signIn(person.email);
    expect((await startEnrolment(victim.token, PASSWORD)).ok).toBe(true);
    const scanned = await secretOf(person.id);

    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const isLocked = new Promise<void>((resolve) => (locked = resolve));
    // Stands in for verifyCode: holds the row lock while confirming, like mfa.ts does.
    const confirmation = db.transaction(async (tx) => {
      await tx.select().from(twoFactors).where(eq(twoFactors.userId, person.id)).for('update');
      await tx.update(twoFactors).set({ verified: true }).where(eq(twoFactors.userId, person.id));
      locked();
      await held;
    });
    await isLocked;
    const restart = startEnrolment(other.token, PASSWORD);
    // Give the restart time to reach the row and wait on the lock.
    await new Promise((resolve) => setTimeout(resolve, 300));
    release();
    await confirmation;
    expect(await restart).toEqual({ ok: false, reason: 'already_enrolled' });
    const row = await factorRow(person.id);
    expect(row.verified).toBe(true);
    expect(await secretOf(person.id)).toBe(scanned);
  });

  it('a restart racing the first code never replaces or resets a confirmed authenticator', async () => {
    for (let round = 0; round < 8; round++) {
      const person = await addPerson('owner');
      const victim = await signIn(person.email);
      const other = await signIn(person.email);
      expect((await startEnrolment(victim.token, PASSWORD)).ok).toBe(true);
      const scanned = await secretOf(person.id);
      const code = await createOTP(scanned).totp();
      const [confirmed, ...restarts] = await Promise.all([
        verifyCode(victim.token, code),
        startEnrolment(other.token, PASSWORD),
        startEnrolment(other.token, PASSWORD),
      ]);
      const row = await factorRow(person.id);
      if (confirmed.ok) {
        // Confirmed first: the scanned secret is kept and confirmed; every restart was refused.
        expect(row.verified).toBe(true);
        expect(await secretOf(person.id)).toBe(scanned);
        expect(restarts).toEqual([
          { ok: false, reason: 'already_enrolled' },
          { ok: false, reason: 'already_enrolled' },
        ]);
      } else {
        // A restart came first: the code was for the replaced secret, so nothing is confirmed.
        expect(confirmed).toEqual({ ok: false, reason: 'invalid_code' });
        expect(row.verified).toBe(false);
        expect(restarts.some((r) => r.ok)).toBe(true);
      }
      expect(await startEnrolment(other.token, PASSWORD)).toEqual(
        confirmed.ok ? { ok: false, reason: 'already_enrolled' } : expect.objectContaining({ ok: true }),
      );
    }
  });

  it('a Catalog Editor may skip it, but once set up must use it', async () => {
    const person = await addPerson('catalog_editor');
    const first = await signIn(person.email);
    expect((await access(first.cookie)).outcome).toBe('allow');

    const editor = await enrolled('catalog_editor');
    expect((await access(editor.cookie)).outcome).toBe('allow');
    const again = await signIn(editor.person.email);
    expect((await access(again.cookie)).outcome).toBe('enter_code');
  });
});

describe('entering the code on a new session', () => {
  it('a password sign-in gets a session that must still pass the code step', async () => {
    const { person } = await enrolled();
    const { cookie, token, sessionId } = await signIn(person.email);
    expect((await access(cookie)).outcome).toBe('enter_code');
    expect(await verifyCode(token, await wrongCode(person.id))).toEqual({ ok: false, reason: 'invalid_code' });
    expect((await access(cookie)).outcome).toBe('enter_code');
    expect(await verifyCode(token, ` ${await currentCode(person.id)} `)).toEqual({ ok: true });
    expect((await sessionRow(sessionId))!.mfaVerifiedAt).toBeInstanceOf(Date);
    expect((await access(cookie)).outcome).toBe('allow');
  });

  it('a session made without the code step (as Google sign-in makes) gets enter_code', async () => {
    const { person } = await enrolled();
    const context = await auth.$context;
    const session = await context.internalAdapter.createSession(person.id);
    const signed = await (await import('better-auth/crypto')).makeSignature(session.token, context.secret);
    const cookie = `better-auth.session_token=${encodeURIComponent(`${session.token}.${signed}`)}`;
    expect((await access(cookie)).outcome).toBe('enter_code');
    expect(await verifyCode(session.token, await currentCode(person.id))).toEqual({ ok: true });
    expect((await access(cookie)).outcome).toBe('allow');
  });

  it('marks only the session that entered the code', async () => {
    const { person } = await enrolled();
    const a = await signIn(person.email);
    const b = await signIn(person.email);
    expect(await verifyCode(a.token, await currentCode(person.id))).toEqual({ ok: true });
    expect((await access(a.cookie)).outcome).toBe('allow');
    expect((await access(b.cookie)).outcome).toBe('enter_code');
  });

  it('refuses malformed codes without counting them', async () => {
    const { person, token } = await enrolled();
    for (const code of ['', '12345', '1234567', 'abcdef', '12 34 5x']) {
      expect(await verifyCode(token, code), code).toEqual({ ok: false, reason: 'invalid_code' });
    }
    expect((await factorRow(person.id)).failedVerificationCount).toBe(0);
  });

  it('refuses an unknown, expired or deactivated session', async () => {
    expect(await verifyCode('no-such-token', '123456')).toEqual({ ok: false, reason: 'no_session' });

    const expired = await enrolled();
    const fresh = await signIn(expired.person.email);
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.id, fresh.sessionId));
    expect(await verifyCode(fresh.token, await currentCode(expired.person.id))).toEqual({ ok: false, reason: 'no_session' });
    expect((await sessionRow(fresh.sessionId))?.mfaVerifiedAt ?? null).toBeNull();

    const inactive = await enrolled();
    const other = await signIn(inactive.person.email);
    await db.update(users).set({ active: false }).where(eq(users.id, inactive.person.id));
    expect(await verifyCode(other.token, await currentCode(inactive.person.id))).toEqual({ ok: false, reason: 'no_session' });
    expect((await access(other.cookie)).outcome).toBe('sign_in');
  });
});

describe('wrong codes lock the code step', () => {
  it(`locks after ${CODE_LOCK_THRESHOLD} wrong codes, refuses even the right one, then unlocks`, async () => {
    const { person } = await enrolled();
    const { token, cookie } = await signIn(person.email);
    for (let attempt = 0; attempt < CODE_LOCK_THRESHOLD; attempt++) {
      expect(await verifyCode(token, await wrongCode(person.id))).toEqual({ ok: false, reason: 'invalid_code' });
    }
    expect(await verifyCode(token, await currentCode(person.id))).toEqual({ ok: false, reason: 'locked' });
    expect((await access(cookie)).outcome).toBe('enter_code');

    const [row] = await db
      .select({ seconds: sql<number>`extract(epoch from ${twoFactors.lockedUntil} - now())::float` })
      .from(twoFactors)
      .where(eq(twoFactors.userId, person.id));
    expect(row!.seconds).toBeGreaterThan(CODE_LOCK_SECONDS - 60);
    expect(row!.seconds).toBeLessThanOrEqual(CODE_LOCK_SECONDS);

    await db.update(twoFactors).set({ lockedUntil: sql`now() - interval '1 second'` }).where(eq(twoFactors.userId, person.id));
    expect(await verifyCode(token, await currentCode(person.id))).toEqual({ ok: true });
    const after = await factorRow(person.id);
    expect(after.failedVerificationCount).toBe(0);
    expect(after.lockedUntil).toBeNull();
  });

  it('backup codes share the same count and lock', async () => {
    const { person, backupCodes } = await enrolled();
    const { token } = await signIn(person.email);
    for (let attempt = 0; attempt < CODE_LOCK_THRESHOLD; attempt++) {
      expect(await verifyBackupCode(token, `wrong-${attempt}xxxx`)).toEqual({ ok: false, reason: 'invalid_code' });
    }
    expect(await verifyBackupCode(token, backupCodes[0]!)).toEqual({ ok: false, reason: 'locked' });
    expect(await verifyCode(token, await currentCode(person.id))).toEqual({ ok: false, reason: 'locked' });
  });

  it('counts every one of many parallel wrong codes, and never more than the limit get checked', async () => {
    const { person } = await enrolled();
    const { token } = await signIn(person.email);
    const wrong = await wrongCode(person.id);
    const results = await Promise.all(Array.from({ length: 15 }, () => verifyCode(token, wrong)));
    expect(results.filter((r) => !r.ok && r.reason === 'invalid_code')).toHaveLength(CODE_LOCK_THRESHOLD);
    expect(results.filter((r) => !r.ok && r.reason === 'locked')).toHaveLength(15 - CODE_LOCK_THRESHOLD);
    expect((await factorRow(person.id)).lockedUntil).toBeInstanceOf(Date);
  });
});

describe('backup codes', () => {
  it('each works once only', async () => {
    const { person, backupCodes } = await enrolled();
    const first = await signIn(person.email);
    expect(await verifyBackupCode(first.token, backupCodes[3]!)).toEqual({ ok: true });
    expect((await access(first.cookie)).outcome).toBe('allow');

    const second = await signIn(person.email);
    expect(await verifyBackupCode(second.token, backupCodes[3]!)).toEqual({ ok: false, reason: 'invalid_code' });
    expect((await access(second.cookie)).outcome).toBe('enter_code');
    expect(await verifyBackupCode(second.token, backupCodes[4]!)).toEqual({ ok: true });
  });

  it('works once only under parallel use', async () => {
    const { person, backupCodes } = await enrolled();
    const tokens = await Promise.all(Array.from({ length: 5 }, async () => (await signIn(person.email)).token));
    const results = await Promise.all(tokens.map((token) => verifyBackupCode(token, backupCodes[0]!)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === 'invalid_code')).toHaveLength(4);
  });

  it('two different codes used at the same time both work', async () => {
    const { person, backupCodes } = await enrolled();
    const [a, b] = await Promise.all([signIn(person.email), signIn(person.email)]);
    const results = await Promise.all([verifyBackupCode(a.token, backupCodes[1]!), verifyBackupCode(b.token, backupCodes[2]!)]);
    expect(results).toEqual([{ ok: true }, { ok: true }]);
  });
});

describe('the library code endpoints cannot be used instead', () => {
  const paths = ['/two-factor/verify-totp', '/two-factor/verify-backup-code'];
  const variants = (path: string) => [path, `${path}/`, path.replace('/verify', '//verify'), path.toUpperCase()];

  it('are not reachable over HTTP, with or without a session', async () => {
    const { person, backupCodes } = await enrolled();
    const { cookie, sessionId } = await signIn(person.email);
    for (const path of paths) {
      for (const variant of variants(path)) {
        for (const withCookie of [cookie, undefined]) {
          const code = path.endsWith('totp') ? await currentCode(person.id) : backupCodes[0]!;
          const response = await request(variant, { cookie: withCookie, body: { code } });
          expect(response.status, `${variant} ${withCookie ? 'with' : 'without'} session`).toBe(404);
        }
      }
    }
    expect((await sessionRow(sessionId))!.mfaVerifiedAt).toBeNull();
    expect((await access(cookie)).outcome).toBe('enter_code');
    // The backup code was not used up.
    expect(await verifyBackupCode((await signIn(person.email)).token, backupCodes[0]!)).toEqual({ ok: true });
  });

  it('are refused through the server API too', async () => {
    const { person, cookie } = await enrolled();
    const headers = new Headers({ cookie });
    await expect(auth.api.verifyTOTP({ headers, body: { code: await currentCode(person.id) } })).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(auth.api.verifyBackupCode({ headers, body: { code: 'aaaaa-bbbbb' } })).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

describe('checkAdminAccess', () => {
  it('reads the role from the database on every check', async () => {
    const { person, cookie } = await enrolled('manager');
    expect((await access(cookie, 'pricing.edit')).outcome).toBe('allow');
    expect((await access(cookie, 'staff.manage')).outcome).toBe('forbidden');
    await db.update(users).set({ role: 'support' }).where(eq(users.id, person.id));
    expect((await access(cookie, 'pricing.view')).outcome).toBe('forbidden');
  });

  it('asks for a new password first', async () => {
    const { person, cookie } = await enrolled();
    await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, person.id));
    expect((await access(cookie)).outcome).toBe('change_password');
  });

  it('without a cookie or with a forged one sends people to sign in', async () => {
    expect((await checkAdminAccess(deps, new Headers(), 'pricing.view')).outcome).toBe('sign_in');
    const forged = await checkAdminAccess(deps, new Headers({ cookie: 'better-auth.session_token=abc.def' }), 'pricing.view');
    expect(forged).toMatchObject({ outcome: 'sign_in', viewer: null, sessionToken: null });
  });

  it('extends the idle deadline and returns the refreshed cookie', async () => {
    const { cookie, sessionId } = await enrolled();
    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() + 25 * 60 * 1000) })
      .where(eq(sessions.id, sessionId));
    const result = await access(cookie);
    expect(result.outcome).toBe('allow');
    const row = await sessionRow(sessionId);
    expect(row!.expiresAt.getTime() - Date.now()).toBeGreaterThan(29 * 60 * 1000);
    expect(result.responseHeaders.getSetCookie().some((c) => c.startsWith('better-auth.session_token='))).toBe(true);
  });

  it('a session past its idle deadline is refused', async () => {
    const { cookie, sessionId } = await enrolled();
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.id, sessionId));
    expect((await access(cookie)).outcome).toBe('sign_in');
  });

  it('only gives a viewer when access is allowed', async () => {
    const { person } = await enrolled();
    const { cookie, token } = await signIn(person.email);
    expect(await access(cookie)).toMatchObject({ outcome: 'enter_code', viewer: null, sessionToken: token });
  });
});

describe('changes made while a call waits for the person lock', () => {
  type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
  /**
   * Holds the person's users row (as Task 7's Owner tools must, first), starts `call` so it reads
   * before the lock and then waits on it, makes `change` in the holding transaction, then commits.
   */
  async function whileHeld<T>(userId: string, change: (tx: Tx) => Promise<unknown>, call: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const isLocked = new Promise<void>((resolve) => (locked = resolve));
    const holder = db.transaction(async (tx) => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('no key update');
      locked();
      await held;
      await change(tx);
    });
    await isLocked;
    const pending = call();
    await new Promise((resolve) => setTimeout(resolve, 300));
    release();
    await holder;
    return pending;
  }

  async function signedInOwner() {
    const person = await addPerson('owner');
    return { person, ...(await signIn(person.email)) };
  }
  const rowsOf = (userId: string) => db.select().from(twoFactors).where(eq(twoFactors.userId, userId));

  describe('startEnrolment', () => {
    it('refuses once the person was deactivated', async () => {
      const { person, token } = await signedInOwner();
      const result = await whileHeld(person.id, (tx) => tx.update(users).set({ active: false }).where(eq(users.id, person.id)), () =>
        startEnrolment(token, PASSWORD),
      );
      expect(result).toEqual({ ok: false, reason: 'no_session' });
      expect(await rowsOf(person.id)).toHaveLength(0);
    });

    it('refuses once the session was ended or ran out', async () => {
      for (const end of ['delete', 'expire'] as const) {
        const { person, token, sessionId } = await signedInOwner();
        const result = await whileHeld(
          person.id,
          (tx) =>
            end === 'delete'
              ? tx.delete(sessions).where(eq(sessions.id, sessionId))
              : tx.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.id, sessionId)),
          () => startEnrolment(token, PASSWORD),
        );
        expect(result, end).toEqual({ ok: false, reason: 'no_session' });
        expect(await rowsOf(person.id), end).toHaveLength(0);
      }
    });

    it('refuses once a password change is required', async () => {
      const { person, token } = await signedInOwner();
      const result = await whileHeld(
        person.id,
        (tx) => tx.update(users).set({ mustChangePassword: true }).where(eq(users.id, person.id)),
        () => startEnrolment(token, PASSWORD),
      );
      expect(result).toEqual({ ok: false, reason: 'change_password' });
      expect(await rowsOf(person.id)).toHaveLength(0);
    });

    it('checks the current password, not the one before a change or reset', async () => {
      const { person, token } = await signedInOwner();
      const newHash = await (await auth.$context).password.hash('a different long password');
      const result = await whileHeld(
        person.id,
        (tx) => tx.update(accounts).set({ password: newHash }).where(eq(accounts.userId, person.id)),
        () => startEnrolment(token, PASSWORD),
      );
      expect(result).toEqual({ ok: false, reason: 'wrong_password' });
      expect((await db.select().from(users).where(eq(users.id, person.id)))[0]!.failedSignInCount).toBe(1);
      expect(await rowsOf(person.id)).toHaveLength(0);
    });

    it('does not re-create an authenticator removed by an Owner reset that ended the sessions', async () => {
      const { person, token } = await enrolled();
      const result = await whileHeld(
        person.id,
        async (tx) => {
          await tx.delete(twoFactors).where(eq(twoFactors.userId, person.id));
          await tx.delete(sessions).where(eq(sessions.userId, person.id));
        },
        () => startEnrolment(token, PASSWORD),
      );
      expect(result).toEqual({ ok: false, reason: 'no_session' });
      expect(await rowsOf(person.id)).toHaveLength(0);
    });
  });

  describe('verifyCode', () => {
    it('refuses once a password change is required, or the person was deactivated', async () => {
      for (const change of ['mustChangePassword', 'active'] as const) {
        const { person } = await enrolled();
        const { token, sessionId } = await signIn(person.email);
        const code = await currentCode(person.id);
        const result = await whileHeld(
          person.id,
          (tx) =>
            tx
              .update(users)
              .set(change === 'active' ? { active: false } : { mustChangePassword: true })
              .where(eq(users.id, person.id)),
          () => verifyCode(token, code),
        );
        expect(result, change).toEqual({ ok: false, reason: change === 'active' ? 'no_session' : 'change_password' });
        expect((await sessionRow(sessionId))!.mfaVerifiedAt, change).toBeNull();
      }
    });

    it('refuses a direct call while the temporary password is still in use', async () => {
      const { person } = await enrolled();
      const { token } = await signIn(person.email);
      await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, person.id));
      expect(await verifyCode(token, await currentCode(person.id))).toEqual({ ok: false, reason: 'change_password' });
    });
  });

  it('a new sign-in for the person does not wait behind the person lock', async () => {
    const person = await addPerson('owner');
    // The row stays held until the sign-in has answered, so one that queued behind it could not
    // answer at all. No speed is asserted: the 10 seconds only end that case, which would
    // otherwise never finish.
    await db.transaction(async (tx) => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, person.id)).for('no key update');
      let giveUp!: NodeJS.Timeout;
      const queued = new Promise<'queued'>((resolve) => (giveUp = setTimeout(resolve, 10_000, 'queued')));
      const signedIn = await Promise.race([signIn(person.email), queued]);
      clearTimeout(giveUp);
      expect(signedIn).not.toBe('queued');
      expect(signedIn).toHaveProperty('token', expect.any(String));
    });
  });
});

describe('the audit log records code checks', () => {
  const codeEntries = async (userId: string) =>
    (await db.select().from(auditLogs).where(eq(auditLogs.entityId, userId)).orderBy(auditLogs.createdAt)).filter((e) =>
      e.action.startsWith('code.'),
    );

  it('records the first code (finishing set-up), wrong codes and backup codes, never the code itself', async () => {
    const { person, token, backupCodes } = await enrolled();
    const wrong = await wrongCode(person.id);
    expect(await verifyCode(token, wrong)).toEqual({ ok: false, reason: 'invalid_code' });
    expect(await verifyCode(token, '12')).toEqual({ ok: false, reason: 'invalid_code' });
    expect(await verifyBackupCode(token, backupCodes[0]!)).toEqual({ ok: true });
    const entries = await codeEntries(person.id);
    expect(entries.map((e) => [e.action, e.userId, e.details])).toEqual([
      ['code.verified', person.id, { method: 'authenticator', enrolment: true }],
      ['code.failed', person.id, { method: 'authenticator', reason: 'invalid_code' }],
      ['code.failed', person.id, { method: 'authenticator', reason: 'malformed' }],
      ['code.verified', person.id, { method: 'backup', enrolment: false }],
    ]);
    const text = JSON.stringify(entries);
    expect(text).not.toContain(wrong);
    expect(text).not.toContain(backupCodes[0]!);
  });

  it('records a refusal while locked', async () => {
    const { person, token } = await enrolled();
    await db.update(twoFactors).set({ lockedUntil: sql`now() + interval '5 minutes'` }).where(eq(twoFactors.userId, person.id));
    expect(await verifyCode(token, await currentCode(person.id))).toEqual({ ok: false, reason: 'locked' });
    expect((await codeEntries(person.id)).at(-1)).toMatchObject({ action: 'code.failed', details: { reason: 'locked' } });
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

    it('a right code is not accepted and a backup code is not used up', async () => {
      const { person, backupCodes } = await enrolled();
      const { token, sessionId } = await signIn(person.email);
      await db.execute(sql`insert into test_audit_failures (match) values (${person.id})`);
      await expect(verifyBackupCode(token, backupCodes[0]!)).rejects.toThrow();
      await expect(verifyCode(token, await currentCode(person.id))).rejects.toThrow();
      expect((await sessionRow(sessionId))!.mfaVerifiedAt).toBeNull();
      await db.execute(sql`delete from test_audit_failures where match = ${person.id}`);
      expect(await verifyBackupCode(token, backupCodes[0]!)).toEqual({ ok: true });
    });

    it('a wrong code is refused and still counted', async () => {
      const { person } = await enrolled();
      const { token } = await signIn(person.email);
      await db.execute(sql`insert into test_audit_failures (match) values (${person.id})`);
      await expect(verifyCode(token, await wrongCode(person.id))).rejects.toThrow();
      expect((await factorRow(person.id)).failedVerificationCount).toBe(1);
    });
  });
});
