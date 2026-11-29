// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import { accounts, auditLogs, closeDb, getDb, sessions, twoFactors, users, type UserRole } from '@argiva/db';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetPassword } from '../admin/staff';
import { SIGN_IN_LOCK_THRESHOLD } from './access';
import { getAuth } from './auth';
import { checkAdminAccess } from './guard';
import { changeOwnPassword } from './password';

const BASE = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';
const NEW_PASSWORD = 'a much better passphrase';
const db = getDb();
const auth = getAuth();

let counter = 0;
const unique = () => ++counter;
const nextIp = () => `10.80.${Math.floor(unique() / 250)}.${counter % 250}`;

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

const signInStatus = async (email: string, password: string) =>
  (await request('/sign-in/email', { body: { email, password } })).status;

async function signIn(email: string, password = PASSWORD) {
  const response = await request('/sign-in/email', { body: { email, password } });
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0]!)
    .find((c) => c.startsWith('better-auth.session_token=') && c !== 'better-auth.session_token=')!;
  const token = decodeURIComponent(cookie.split('=')[1]!).split('.')[0]!;
  const [session] = await db.select().from(sessions).where(eq(sessions.token, token));
  return { cookie, token, sessionId: session!.id };
}

async function addPerson(role: UserRole = 'catalog_editor', options: { mustChangePassword?: boolean; active?: boolean } = {}) {
  const [user] = await db
    .insert(users)
    .values({
      email: `pw-${unique()}@example.test`,
      name: 'Password Person',
      role,
      mustChangePassword: options.mustChangePassword ?? true,
      active: options.active ?? true,
    })
    .returning();
  await db.insert(accounts).values({ userId: user!.id, providerId: 'credential', accountId: user!.id, password: await hashPassword(PASSWORD) });
  return user!;
}

const userRow = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0]!;
const hashOf = async (id: string) =>
  (await db.select().from(accounts).where(and(eq(accounts.userId, id), eq(accounts.providerId, 'credential'))))[0]!.password!;
const auditFor = (id: string) => db.select().from(auditLogs).where(eq(auditLogs.entityId, id)).orderBy(auditLogs.createdAt);

beforeAll(async () => {
  expect((await request('/ok')).status).toBe(200);
});

afterAll(async () => {
  const text = JSON.stringify(await db.select().from(auditLogs));
  for (const value of [PASSWORD, NEW_PASSWORD, 'wrong password!']) expect(text).not.toContain(value);
  await closeDb();
});

describe("the library's change-password is switched off", () => {
  it('returns 404 over HTTP, in any spelling, and through auth.api; the password is unchanged', async () => {
    const person = await addPerson('catalog_editor', { mustChangePassword: false });
    const { cookie } = await signIn(person.email);
    const before = await hashOf(person.id);
    for (const path of ['/change-password', '/change-password/', '//change-password', '/CHANGE-PASSWORD']) {
      const response = await request(path, { cookie, body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD } });
      expect(response.status, path).toBe(404);
    }
    await expect(
      auth.api.changePassword({ headers: new Headers({ cookie }), body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD } }),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(await hashOf(person.id)).toBe(before);
  });
});

describe('changeOwnPassword', () => {
  it('changes the temporary password: clears the flag, confirms the email, ends other sessions, keeps this one', async () => {
    const person = await addPerson('catalog_editor', { mustChangePassword: true });
    const current = await signIn(person.email);
    const other = await signIn(person.email);
    expect((await checkAdminAccess({ auth, db }, new Headers({ cookie: current.cookie }), 'pricing.view')).outcome).toBe('change_password');

    expect(await changeOwnPassword(current.token, PASSWORD, NEW_PASSWORD)).toEqual({ ok: true });
    expect(await userRow(person.id)).toMatchObject({ mustChangePassword: false, emailVerified: true, failedSignInCount: 0 });
    expect(await verifyPassword({ hash: await hashOf(person.id), password: NEW_PASSWORD })).toBe(true);
    const left = await db.select().from(sessions).where(eq(sessions.userId, person.id));
    expect(left.map((s) => s.id)).toEqual([current.sessionId]);
    expect(left.map((s) => s.id)).not.toContain(other.sessionId);
    expect((await checkAdminAccess({ auth, db }, new Headers({ cookie: current.cookie }), 'pricing.view')).outcome).toBe('allow');

    expect(await signInStatus(person.email, PASSWORD)).toBe(401);
    expect(await signInStatus(person.email, NEW_PASSWORD)).toBe(200);
    const entries = (await auditFor(person.id)).filter((e) => e.action === 'password.changed');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ userId: person.id, entityType: 'user' });
  });

  it('refuses a new password that is too short, too long or the same, without counting', async () => {
    const person = await addPerson();
    const { token } = await signIn(person.email);
    const before = await hashOf(person.id);
    expect(await changeOwnPassword(token, PASSWORD, 'short')).toMatchObject({ ok: false, reason: 'too_short' });
    expect(await changeOwnPassword(token, PASSWORD, 'x'.repeat(129))).toMatchObject({ ok: false, reason: 'too_long' });
    expect(await changeOwnPassword(token, PASSWORD, PASSWORD)).toMatchObject({ ok: false, reason: 'same_password' });
    expect(await hashOf(person.id)).toBe(before);
    expect(await userRow(person.id)).toMatchObject({ mustChangePassword: true, failedSignInCount: 0 });
  });

  it('counts a wrong current password towards the lock; the 10th locks it and sign-in', async () => {
    const person = await addPerson();
    const { token } = await signIn(person.email);
    for (let n = 0; n < SIGN_IN_LOCK_THRESHOLD; n++) {
      expect(await changeOwnPassword(token, 'wrong password!', NEW_PASSWORD)).toMatchObject({ ok: false, reason: 'wrong_password' });
    }
    expect(await changeOwnPassword(token, PASSWORD, NEW_PASSWORD)).toMatchObject({ ok: false, reason: 'password_locked' });
    expect(await signInStatus(person.email, PASSWORD)).toBe(429);
    const failures = (await auditFor(person.id)).filter((e) => e.action === 'password.change_failed');
    expect(failures).toHaveLength(SIGN_IN_LOCK_THRESHOLD + 1);
  });

  it('checks at most 10 wrong passwords in a row, even all at once', async () => {
    const person = await addPerson();
    const { token } = await signIn(person.email);
    const results = await Promise.all(Array.from({ length: 30 }, () => changeOwnPassword(token, 'wrong password!', NEW_PASSWORD)));
    const reasons = results.map((r) => (r.ok ? 'ok' : r.reason));
    expect(reasons.filter((r) => r === 'wrong_password')).toHaveLength(SIGN_IN_LOCK_THRESHOLD);
    expect(reasons.filter((r) => r === 'password_locked')).toHaveLength(30 - SIGN_IN_LOCK_THRESHOLD);
  });

  it('a right current password clears the count', async () => {
    const person = await addPerson();
    const { token } = await signIn(person.email);
    for (let n = 0; n < SIGN_IN_LOCK_THRESHOLD - 1; n++) await changeOwnPassword(token, 'wrong password!', NEW_PASSWORD);
    expect(await changeOwnPassword(token, PASSWORD, NEW_PASSWORD)).toEqual({ ok: true });
    expect((await userRow(person.id)).failedSignInCount).toBe(0);
  });

  it('refuses an unknown, expired or deactivated session', async () => {
    expect(await changeOwnPassword('no-such-token', PASSWORD, NEW_PASSWORD)).toMatchObject({ ok: false, reason: 'no_session' });
    const person = await addPerson();
    const { token, sessionId } = await signIn(person.email);
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.id, sessionId));
    expect(await changeOwnPassword(token, PASSWORD, NEW_PASSWORD)).toMatchObject({ ok: false, reason: 'no_session' });
    const second = await signIn(person.email);
    await db.update(users).set({ active: false }).where(eq(users.id, person.id));
    expect(await changeOwnPassword(second.token, PASSWORD, NEW_PASSWORD)).toMatchObject({ ok: false, reason: 'no_session' });
    expect(await verifyPassword({ hash: await hashOf(person.id), password: PASSWORD })).toBe(true);
  });

  it('a later change (no temporary password) needs the authenticator step first where the guard needs it', async () => {
    const person = await addPerson('owner', { mustChangePassword: false });
    const { token, sessionId } = await signIn(person.email);
    // Owner without an authenticator: set one up first.
    expect(await changeOwnPassword(token, PASSWORD, NEW_PASSWORD)).toMatchObject({ ok: false, reason: 'code_required' });
    await db.insert(twoFactors).values({ userId: person.id, secret: 'unused', backupCodes: 'unused', verified: true });
    // Enrolled, but this session has not passed the code step.
    expect(await changeOwnPassword(token, PASSWORD, NEW_PASSWORD)).toMatchObject({ ok: false, reason: 'code_required' });
    await db.update(sessions).set({ mfaVerifiedAt: new Date() }).where(eq(sessions.id, sessionId));
    expect(await changeOwnPassword(token, PASSWORD, NEW_PASSWORD)).toEqual({ ok: true });
  });

  it('a temporary password can be changed before the authenticator step (the guard asks for it first)', async () => {
    const person = await addPerson('owner', { mustChangePassword: true });
    await db.insert(twoFactors).values({ userId: person.id, secret: 'unused', backupCodes: 'unused', verified: true });
    const { token } = await signIn(person.email);
    expect(await changeOwnPassword(token, PASSWORD, NEW_PASSWORD)).toEqual({ ok: true });
  });

  it("an Owner's reset is never overwritten by a change that was in flight", async () => {
    const owner = await addPerson('owner', { mustChangePassword: false });
    const ownerViewer = { id: owner.id, name: owner.name, email: owner.email, role: 'owner' as const };
    for (let round = 0; round < 8; round++) {
      const person = await addPerson('catalog_editor', { mustChangePassword: true });
      const { token } = await signIn(person.email);
      const [changed, reset] = await Promise.all([
        changeOwnPassword(token, PASSWORD, NEW_PASSWORD),
        resetPassword(ownerViewer, { userId: person.id }),
      ]);
      if (!reset.ok) throw new Error(reset.reason);
      // Whatever the order, the Owner's reset is the final state.
      const row = await userRow(person.id);
      expect(row.mustChangePassword).toBe(true);
      expect(await verifyPassword({ hash: await hashOf(person.id), password: reset.temporaryPassword })).toBe(true);
      // Either the change ran first (and its session was then ended), or it found its session gone.
      expect(changed.ok ? 'ok' : changed.reason).toMatch(/^(ok|no_session)$/);
      expect(await db.select().from(sessions).where(eq(sessions.userId, person.id))).toHaveLength(0);
    }
  });

  it('waits for a transaction holding the person, then sees what changed', async () => {
    const owner = await addPerson('owner', { mustChangePassword: false });
    const person = await addPerson('catalog_editor', { mustChangePassword: true });
    const { token } = await signIn(person.email);
    let pending: ReturnType<typeof changeOwnPassword> | undefined;
    await db.transaction(async (holder) => {
      await holder.select({ id: users.id }).from(users).where(eq(users.id, person.id)).for('no key update');
      pending = changeOwnPassword(token, PASSWORD, NEW_PASSWORD);
      await new Promise((resolve) => setTimeout(resolve, 200));
      // An Owner-style reset inside the holder: new hash, sessions ended.
      await holder.update(accounts).set({ password: await hashPassword('owner chosen temp 1') }).where(eq(accounts.userId, person.id));
      await holder.delete(sessions).where(eq(sessions.userId, person.id));
    });
    expect(await pending!).toMatchObject({ ok: false, reason: 'no_session' });
    expect(await verifyPassword({ hash: await hashOf(person.id), password: 'owner chosen temp 1' })).toBe(true);
    expect(owner.id).toBeTruthy();
  });

  it('keeps the old password when the audit entry cannot be written, but still counts wrong ones', async () => {
    const person = await addPerson();
    const { token } = await signIn(person.email);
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
    await db.execute(sql`insert into test_audit_failures (match) values (${person.id})`);
    try {
      await expect(changeOwnPassword(token, PASSWORD, NEW_PASSWORD)).rejects.toThrow();
      expect(await verifyPassword({ hash: await hashOf(person.id), password: PASSWORD })).toBe(true);
      expect((await userRow(person.id)).mustChangePassword).toBe(true);
      await expect(changeOwnPassword(token, 'wrong password!', NEW_PASSWORD)).rejects.toThrow();
      expect((await userRow(person.id)).failedSignInCount).toBe(1);
    } finally {
      await db.execute(sql`drop trigger if exists test_refuse_audit on audit_logs`);
    }
  });
});
