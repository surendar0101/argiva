// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
import { accounts, auditLogs, closeDb, getDb, sessions, twoFactors, users, type UserRole } from '@argiva/db';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIN_PASSWORD_LENGTH } from '../auth/access';
import { getAuth } from '../auth/auth';
import { checkAdminAccess, type Viewer } from '../auth/guard';
import { startEnrolment } from '../auth/mfa';
import { changeOwnPassword } from '../auth/password';
import { recordAudit } from './audit';
import { addStaff, listStaff, resetAuthenticator, resetPassword, setActive, setRole, type StaffResult } from './staff';

const BASE = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';
const db = getDb();
const auth = getAuth();

let counter = 0;
const unique = () => ++counter;
const nextIp = () => `10.70.${Math.floor(unique() / 250)}.${counter % 250}`;
const email = (label: string) => `staff-${label}-${unique()}@example.test`;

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

const signInResponse = (address: string, password: string) => request('/sign-in/email', { body: { email: address, password } });

async function signIn(address: string, password = PASSWORD) {
  const response = await signInResponse(address, password);
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0]!)
    .find((c) => c.startsWith('better-auth.session_token=') && c !== 'better-auth.session_token=');
  if (!cookie) throw new Error('no session cookie');
  const token = decodeURIComponent(cookie.split('=')[1]!).split('.')[0]!;
  const [session] = await db.select().from(sessions).where(eq(sessions.token, token));
  return { cookie, token, sessionId: session!.id };
}

async function addPerson(role: UserRole = 'manager', options: { active?: boolean; mustChangePassword?: boolean } = {}) {
  const [user] = await db
    .insert(users)
    .values({
      email: email(role),
      name: `Test ${role}`,
      role,
      active: options.active ?? true,
      mustChangePassword: options.mustChangePassword ?? false,
    })
    .returning();
  await db.insert(accounts).values({
    userId: user!.id,
    providerId: 'credential',
    accountId: user!.id,
    password: await hashPassword(PASSWORD),
  });
  return user!;
}

const viewerOf = (person: { id: string; name: string; email: string; role: string }): Viewer => ({
  id: person.id,
  name: person.name,
  email: person.email,
  role: person.role as Viewer['role'],
});

/** An Owner who has passed every step, so the guard allows them. */
async function allowedSession(person: { id: string; email: string }) {
  const signedIn = await signIn(person.email);
  await db
    .insert(twoFactors)
    .values({ userId: person.id, secret: 'not-used-in-these-tests', backupCodes: 'not-used', verified: true })
    .onConflictDoNothing();
  await db.update(sessions).set({ mfaVerifiedAt: new Date() }).where(eq(sessions.id, signedIn.sessionId));
  return signedIn;
}

const access = (cookie: string) => checkAdminAccess({ auth, db }, new Headers({ cookie }), 'pricing.view');
const userRow = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0]!;
const sessionsOf = (userId: string) => db.select().from(sessions).where(eq(sessions.userId, userId));
const credentialOf = async (userId: string) =>
  (await db.select().from(accounts).where(and(eq(accounts.userId, userId), eq(accounts.providerId, 'credential'))))[0]!;
const auditFor = (entityId: string) =>
  db.select().from(auditLogs).where(eq(auditLogs.entityId, entityId)).orderBy(auditLogs.createdAt);
const activeOwners = async () =>
  (await db.select({ n: sql<number>`count(*)::int` }).from(users).where(and(eq(users.role, 'owner'), eq(users.active, true))))[0]!.n;

/** The last-Owner rule counts every Owner in the database, so these tests start from none. */
const retireOtherOwners = () => db.update(users).set({ active: false }).where(and(eq(users.role, 'owner'), eq(users.active, true)));

function ok<T extends StaffResult<object>>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`refused: ${result.reason} (${result.message})`);
  return result as Extract<T, { ok: true }>;
}

/** Every value people must never see in the audit log. */
const secretValues = new Set<string>([PASSWORD]);

beforeAll(async () => {
  expect((await request('/ok')).status).toBe(200);
  // Lets a test make the audit write fail for one person (by entity id or by the email in details).
  await db.execute(sql`create table if not exists test_audit_failures (match text primary key)`);
  await db.execute(sql`
    create or replace function test_refuse_audit() returns trigger language plpgsql as $$
    begin
      if exists (select 1 from test_audit_failures where match = new.entity_id or match = new.details->>'email') then
        raise exception 'audit write refused by the test';
      end if;
      return new;
    end $$`);
  await db.execute(sql`drop trigger if exists test_refuse_audit on audit_logs`);
  await db.execute(sql`create trigger test_refuse_audit before insert on audit_logs for each row execute function test_refuse_audit()`);
});

afterAll(async () => {
  // No audit row anywhere holds a password, temporary password or hash.
  const rows = await db.select().from(auditLogs);
  const text = JSON.stringify(rows);
  for (const value of secretValues) expect(text).not.toContain(value);
  expect(text).not.toMatch(/\$scrypt|[0-9a-f]{32}:[0-9a-f]{64}/i);
  await db.execute(sql`drop trigger if exists test_refuse_audit on audit_logs`);
  await closeDb();
});

describe('only an active Owner may manage staff', () => {
  it('refuses Managers and Catalog Editors for every change, and changes nothing', async () => {
    const target = await addPerson('catalog_editor');
    for (const role of ['manager', 'catalog_editor'] as const) {
      const viewer = viewerOf(await addPerson(role));
      const results = [
        await addStaff(viewer, { name: 'Someone', email: email('refused'), role: 'manager' }),
        await setRole(viewer, { userId: target.id, role: 'owner' }),
        await setActive(viewer, { userId: target.id, active: false }),
        await resetPassword(viewer, { userId: target.id }),
        await resetAuthenticator(viewer, { userId: target.id }),
      ];
      for (const result of results) expect(result).toMatchObject({ ok: false, reason: 'forbidden' });
    }
    expect(await userRow(target.id)).toMatchObject({ role: 'catalog_editor', active: true, mustChangePassword: false });
    expect(await auditFor(target.id)).toHaveLength(0);
  });

  it('re-checks the database: a viewer object that still says Owner is refused once demoted or deactivated', async () => {
    const target = await addPerson('catalog_editor');
    const demoted = await addPerson('owner');
    const viewer = viewerOf(demoted);
    await db.update(users).set({ role: 'manager' }).where(eq(users.id, demoted.id));
    expect(await setRole(viewer, { userId: target.id, role: 'manager' })).toMatchObject({ ok: false, reason: 'forbidden' });

    const deactivated = await addPerson('owner');
    await db.update(users).set({ active: false }).where(eq(users.id, deactivated.id));
    expect(await resetPassword(viewerOf(deactivated), { userId: target.id })).toMatchObject({ ok: false, reason: 'forbidden' });

    // A role the viewer object claims but cannot be (made-up) is refused before any database work.
    expect(await setActive({ ...viewer, role: 'toString' as never }, { userId: target.id, active: false })).toMatchObject({
      ok: false,
      reason: 'forbidden',
    });
    expect(await userRow(target.id)).toMatchObject({ role: 'catalog_editor', active: true });
  });
});

describe('adding people', () => {
  it('adds a person who must change the temporary password, which is returned once', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const address = email('new');
    const added = ok(await addStaff(owner, { name: '  Asha Rao ', email: `  ${address.toUpperCase()} `, role: 'manager' }));
    secretValues.add(added.temporaryPassword);
    expect(added.temporaryPassword.length).toBeGreaterThanOrEqual(MIN_PASSWORD_LENGTH);

    const person = await userRow(added.userId);
    expect(person).toMatchObject({
      email: address,
      name: 'Asha Rao',
      role: 'manager',
      active: true,
      mustChangePassword: true,
      emailVerified: false,
      failedSignInCount: 0,
    });
    expect(person.twoFactorEnabled).not.toBe(true);
    const credential = await credentialOf(added.userId);
    expect(credential.accountId).toBe(added.userId);
    expect(credential.password).not.toContain(added.temporaryPassword);
    expect(await verifyPassword({ hash: credential.password!, password: added.temporaryPassword })).toBe(true);

    // The temporary password signs in, and the guard asks for a new password first.
    const { cookie } = await signIn(address, added.temporaryPassword);
    expect((await access(cookie)).outcome).toBe('change_password');
  });

  it('makes a different, long random password each time', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const passwords = new Set<string>();
    for (let n = 0; n < 5; n++) {
      const { temporaryPassword } = ok(await addStaff(owner, { name: 'Random', email: email('random'), role: 'catalog_editor' }));
      secretValues.add(temporaryPassword);
      expect(temporaryPassword).toMatch(/^[A-Za-z0-9]{5}(-[A-Za-z0-9]{5}){3}$/);
      passwords.add(temporaryPassword);
    }
    expect(passwords.size).toBe(5);
  });

  it('refuses an email already added, whatever its letter case, with a plain message', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const existing = await addPerson('catalog_editor');
    const result = await addStaff(owner, { name: 'Copy', email: ` ${existing.email.toUpperCase()}`, role: 'manager' });
    expect(result).toEqual({ ok: false, reason: 'duplicate_email', message: 'Someone with this email has already been added.' });
    expect(await db.select().from(users).where(eq(users.email, existing.email))).toHaveLength(1);
  });

  it('refuses a missing name, a malformed email and a role that is not an admin role', async () => {
    const owner = viewerOf(await addPerson('owner'));
    expect(await addStaff(owner, { name: '   ', email: email('noname'), role: 'manager' })).toMatchObject({ ok: false, reason: 'invalid_name' });
    for (const bad of ['', 'not-an-email', 'a@b', 'two@@example.test', 'space in@example.test']) {
      expect(await addStaff(owner, { name: 'X', email: bad, role: 'manager' })).toMatchObject({ ok: false, reason: 'invalid_email' });
    }
    for (const role of ['support', 'fulfilment', 'admin', 'toString', '']) {
      expect(await addStaff(owner, { name: 'X', email: email('badrole'), role: role as never })).toMatchObject({
        ok: false,
        reason: 'invalid_role',
      });
    }
  });

  it('records who added whom, with no password in the details', async () => {
    const ownerRow = await addPerson('owner');
    const added = ok(await addStaff(viewerOf(ownerRow), { name: 'Audited', email: email('audited'), role: 'catalog_editor' }));
    secretValues.add(added.temporaryPassword);
    const [entry, ...rest] = await auditFor(added.userId);
    const person = await userRow(added.userId);
    expect(rest).toHaveLength(0);
    expect(entry).toMatchObject({ userId: ownerRow.id, action: 'staff.added', entityType: 'user', entityId: added.userId });
    expect(entry!.details).toEqual({ email: person.email, name: 'Audited', role: 'catalog_editor' });
    expect(JSON.stringify(entry)).not.toContain(added.temporaryPassword);
  });

  it('adds nobody when the audit entry cannot be written', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const address = email('auditfail');
    await db.execute(sql`insert into test_audit_failures (match) values (${address})`);
    await expect(addStaff(owner, { name: 'Nope', email: address, role: 'manager' })).rejects.toThrow();
    expect(await db.select().from(users).where(eq(users.email, address))).toHaveLength(0);
  });
});

describe('changing roles', () => {
  it('changes the role and records the old and new role', async () => {
    const ownerRow = await addPerson('owner');
    const target = await addPerson('catalog_editor');
    expect(await setRole(viewerOf(ownerRow), { userId: target.id, role: 'manager' })).toEqual({ ok: true });
    expect((await userRow(target.id)).role).toBe('manager');
    const [entry] = await auditFor(target.id);
    expect(entry).toMatchObject({ userId: ownerRow.id, action: 'staff.role_changed', details: { from: 'catalog_editor', to: 'manager' } });
  });

  it('refuses a role that is not an admin role, and an unknown person', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('catalog_editor');
    expect(await setRole(owner, { userId: target.id, role: 'support' as never })).toMatchObject({ ok: false, reason: 'invalid_role' });
    expect(await setRole(owner, { userId: '00000000-0000-4000-8000-000000000000', role: 'manager' })).toMatchObject({
      ok: false,
      reason: 'not_found',
    });
    expect(await setRole(owner, { userId: 'not-a-uuid', role: 'manager' })).toMatchObject({ ok: false, reason: 'not_found' });
    expect((await userRow(target.id)).role).toBe('catalog_editor');
  });

  it('keeps the old role when the audit entry cannot be written', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('catalog_editor');
    await db.execute(sql`insert into test_audit_failures (match) values (${target.id})`);
    await expect(setRole(owner, { userId: target.id, role: 'manager' })).rejects.toThrow();
    expect((await userRow(target.id)).role).toBe('catalog_editor');
  });
});

describe('deactivating people', () => {
  it('ends their sessions at once; the next guard check and sign-in are refused', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('catalog_editor');
    const first = await signIn(target.email);
    await signIn(target.email);
    expect((await access(first.cookie)).outcome).toBe('allow');

    expect(await setActive(owner, { userId: target.id, active: false })).toEqual({ ok: true });
    expect(await sessionsOf(target.id)).toHaveLength(0);
    expect((await access(first.cookie)).outcome).toBe('sign_in');
    expect((await signInResponse(target.email, PASSWORD)).status).toBe(401);
    expect((await auditFor(target.id)).map((e) => e.action)).toContain('staff.deactivated');

    expect(await setActive(owner, { userId: target.id, active: true })).toEqual({ ok: true });
    expect((await signInResponse(target.email, PASSWORD)).status).toBe(200);
    expect((await auditFor(target.id)).map((e) => e.action)).toContain('staff.reactivated');
  });

  it('a session that a sign-in in flight inserts after the deactivation gains nothing', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('catalog_editor');
    // The sign-in read "active" just before the deactivation, then inserted its session after it:
    // simulated by putting back a real session (and its signed cookie) once the deactivation is done.
    const late = await signIn(target.email);
    const [row] = await db.select().from(sessions).where(eq(sessions.id, late.sessionId));
    expect(await setActive(owner, { userId: target.id, active: false })).toEqual({ ok: true });
    await db.insert(sessions).values(row!);
    expect((await access(late.cookie)).outcome).toBe('sign_in');
    expect((await sessionsOf(target.id)).length).toBe(1);
  });

  it('refuses anything but true or false, such as the text "true" from a form', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('catalog_editor');
    await signIn(target.email);
    for (const value of ['true', 'false', 1, 0, null, undefined, 'yes']) {
      expect(await setActive(owner, { userId: target.id, active: value as never }), String(value)).toEqual({
        ok: false,
        reason: 'invalid_status',
        message: 'Choose whether the person is active or deactivated.',
      });
    }
    expect((await userRow(target.id)).active).toBe(true);
    expect(await sessionsOf(target.id)).toHaveLength(1);
    expect((await auditFor(target.id)).filter((e) => e.action.startsWith('staff.'))).toHaveLength(0);
  });

  it('keeps them active and signed in when the audit entry cannot be written', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('catalog_editor');
    await signIn(target.email);
    await db.execute(sql`insert into test_audit_failures (match) values (${target.id})`);
    await expect(setActive(owner, { userId: target.id, active: false })).rejects.toThrow();
    expect((await userRow(target.id)).active).toBe(true);
    expect(await sessionsOf(target.id)).toHaveLength(1);
  });
});

describe('the last active Owner', () => {
  it('cannot be deactivated or demoted, even by themselves', async () => {
    await retireOtherOwners();
    const only = await addPerson('owner');
    expect(await setActive(viewerOf(only), { userId: only.id, active: false })).toEqual({
      ok: false,
      reason: 'last_owner',
      message: 'There must always be at least one active Owner. Make someone else an Owner first.',
    });
    expect(await setRole(viewerOf(only), { userId: only.id, role: 'manager' })).toMatchObject({ ok: false, reason: 'last_owner' });
    expect(await userRow(only.id)).toMatchObject({ role: 'owner', active: true });
  });

  it('with a second Owner, either may step down, but not both', async () => {
    await retireOtherOwners();
    const a = await addPerson('owner');
    const b = await addPerson('owner');
    expect(await setRole(viewerOf(a), { userId: a.id, role: 'manager' })).toEqual({ ok: true });
    // a is no longer an Owner, so a may not manage staff any more.
    expect(await setActive(viewerOf(a), { userId: b.id, active: false })).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await setActive(viewerOf(b), { userId: b.id, active: false })).toMatchObject({ ok: false, reason: 'last_owner' });
    expect(await activeOwners()).toBe(1);
  });

  it('a deactivated Owner does not count; reactivating one does', async () => {
    await retireOtherOwners();
    const a = await addPerson('owner');
    const b = await addPerson('owner', { active: false });
    expect(await setActive(viewerOf(a), { userId: a.id, active: false })).toMatchObject({ ok: false, reason: 'last_owner' });
    expect(await setActive(viewerOf(a), { userId: b.id, active: true })).toEqual({ ok: true });
    expect(await setActive(viewerOf(a), { userId: a.id, active: false })).toEqual({ ok: true });
    expect(await activeOwners()).toBe(1);
  });

  type Move = (actor: Viewer, other: Viewer) => Promise<StaffResult<object>>;
  /** [first, second, how many may succeed]. */
  const moves: Record<string, [Move, Move, number[]?]> = {
    'deactivate each other': [
      (a, b) => setActive(a, { userId: b.id, active: false }),
      (b, a) => setActive(b, { userId: a.id, active: false }),
    ],
    'demote each other': [(a, b) => setRole(a, { userId: b.id, role: 'manager' }), (b, a) => setRole(b, { userId: a.id, role: 'manager' })],
    'each deactivates themselves': [(a) => setActive(a, { userId: a.id, active: false }), (b) => setActive(b, { userId: b.id, active: false })],
    'each demotes themselves': [(a) => setRole(a, { userId: a.id, role: 'catalog_editor' }), (b) => setRole(b, { userId: b.id, role: 'catalog_editor' })],
    'one deactivates the other while that one demotes themselves': [
      (a, b) => setActive(a, { userId: b.id, active: false }),
      (b) => setRole(b, { userId: b.id, role: 'manager' }),
      // If b steps down first, a may then deactivate b (no longer an Owner): both succeed, a remains.
      [1, 2],
    ],
  };

  for (const [name, [first, second, allowed = [1]]] of Object.entries(moves)) {
    it(`two Owners at the same moment (${name}): one Owner always remains`, async () => {
      for (let round = 0; round < 6; round++) {
        await retireOtherOwners();
        const a = viewerOf(await addPerson('owner'));
        const b = viewerOf(await addPerson('owner'));
        // Both hold signed-in sessions, so session deletion is part of the race.
        await Promise.all([signIn(a.email), signIn(b.email)]);
        const results = await Promise.all([first(a, b), second(b, a)]);
        expect(allowed, JSON.stringify(results)).toContain(results.filter((r) => r.ok).length);
        for (const refused of results.filter((r) => !r.ok)) expect(['last_owner', 'forbidden']).toContain(refused.ok ? '' : refused.reason);
        expect(await activeOwners()).toBe(1);
      }
    });
  }
});

describe('resetting a password', () => {
  it('gives a new temporary password, ends sessions, clears the lock and needs a change', async () => {
    const ownerRow = await addPerson('owner');
    const target = await addPerson('manager');
    await signIn(target.email);
    await db
      .update(users)
      .set({ failedSignInCount: 7, signInLockedUntil: sql`now() + interval '10 minutes'` })
      .where(eq(users.id, target.id));

    const { temporaryPassword } = ok(await resetPassword(viewerOf(ownerRow), { userId: target.id }));
    secretValues.add(temporaryPassword);
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(MIN_PASSWORD_LENGTH);
    expect(await sessionsOf(target.id)).toHaveLength(0);
    expect(await userRow(target.id)).toMatchObject({ mustChangePassword: true, failedSignInCount: 0, signInLockedUntil: null });

    expect((await signInResponse(target.email, PASSWORD)).status).toBe(401);
    const { cookie } = await signIn(target.email, temporaryPassword);
    expect((await access(cookie)).outcome).toBe('change_password');

    const [entry] = (await auditFor(target.id)).filter((e) => e.action === 'staff.password_reset');
    expect(entry).toMatchObject({ userId: ownerRow.id, entityId: target.id });
    expect(JSON.stringify(entry)).not.toContain(temporaryPassword);
  });

  it('a session that a sign-in in flight inserts after the reset can only change the password, which needs the new one', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('manager');
    // The sign-in checked the old password just before the reset, then inserted its session after
    // it: simulated by putting back a real session (and its signed cookie) once the reset is done.
    const late = await signIn(target.email);
    const [row] = await db.select().from(sessions).where(eq(sessions.id, late.sessionId));
    const { temporaryPassword } = ok(await resetPassword(owner, { userId: target.id }));
    secretValues.add(temporaryPassword);
    await db.insert(sessions).values(row!);
    const { token, cookie } = late;
    expect((await access(cookie)).outcome).toBe('change_password');
    expect(await changeOwnPassword(token, PASSWORD, 'a brand new password')).toMatchObject({ ok: false, reason: 'wrong_password' });
    // The real person changes it from their own session; the late session ends.
    const real = await signIn(target.email, temporaryPassword);
    expect(await changeOwnPassword(real.token, temporaryPassword, 'a brand new password')).toEqual({ ok: true });
    expect((await sessionsOf(target.id)).map((s) => s.token)).toEqual([real.token]);
  });

  it('waits for a transaction holding the person (the lock order: the users row first)', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('manager');
    let resetDone = false;
    let doneBeforeRelease = true;
    let pending: ReturnType<typeof resetPassword> | undefined;
    await db.transaction(async (holder) => {
      await holder.select({ id: users.id }).from(users).where(eq(users.id, target.id)).for('no key update');
      pending = resetPassword(owner, { userId: target.id }).then((r) => {
        resetDone = true;
        return r;
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      doneBeforeRelease = resetDone;
    });
    expect(doneBeforeRelease).toBe(false);
    secretValues.add(ok(await pending!).temporaryPassword);
  });

  it('keeps the old password when the audit entry cannot be written', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('manager');
    const before = (await credentialOf(target.id)).password;
    await db.execute(sql`insert into test_audit_failures (match) values (${target.id})`);
    await expect(resetPassword(owner, { userId: target.id })).rejects.toThrow();
    expect((await credentialOf(target.id)).password).toBe(before);
    expect((await userRow(target.id)).mustChangePassword).toBe(false);
  });
});

describe('resetting an authenticator', () => {
  it('removes it, replaces the password and ends sessions; only the new password can set one up again', async () => {
    const ownerRow = await addPerson('owner');
    const target = await addPerson('manager');
    const signedIn = await allowedSession(target);
    expect((await access(signedIn.cookie)).outcome).toBe('allow');
    await db.update(twoFactors).set({ failedVerificationCount: 4 }).where(eq(twoFactors.userId, target.id));

    await db
      .update(users)
      .set({ failedSignInCount: 10, signInLockedUntil: new Date(Date.now() + 60_000) })
      .where(eq(users.id, target.id));

    const { temporaryPassword } = ok(await resetAuthenticator(viewerOf(ownerRow), { userId: target.id }));
    secretValues.add(temporaryPassword);
    expect(await db.select().from(twoFactors).where(eq(twoFactors.userId, target.id))).toHaveLength(0);
    expect(await sessionsOf(target.id)).toHaveLength(0);
    expect((await access(signedIn.cookie)).outcome).toBe('sign_in');
    expect((await userRow(target.id)).twoFactorEnabled).not.toBe(true);

    // Someone who knows the old password must not be able to set up their own phone.
    const { password: hash } = await credentialOf(target.id);
    expect(await verifyPassword({ hash: hash!, password: PASSWORD })).toBe(false);
    expect(await userRow(target.id)).toMatchObject({ mustChangePassword: true, failedSignInCount: 0, signInLockedUntil: null });

    const again = await signIn(target.email, temporaryPassword);
    expect((await access(again.cookie)).outcome).toBe('change_password');
    expect(await changeOwnPassword(again.token, temporaryPassword, 'a brand new password')).toEqual({ ok: true });
    const chosen = await signIn(target.email, 'a brand new password');
    expect((await access(chosen.cookie)).outcome).toBe('enrol_code');
    const [entry] = (await auditFor(target.id)).filter((e) => e.action === 'staff.authenticator_reset');
    expect(entry).toMatchObject({ userId: ownerRow.id });
    expect(JSON.stringify(entry)).not.toContain(temporaryPassword);
  });

  it('gives nothing to someone who knows the old password, even with a sign-in in flight during the reset', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('manager');
    // The thief's sign-in checked the old password just before the reset and saved its session after it.
    const late = await signIn(target.email);
    const [row] = await db.select().from(sessions).where(eq(sessions.id, late.sessionId));
    secretValues.add(ok(await resetAuthenticator(owner, { userId: target.id })).temporaryPassword);
    await db.insert(sessions).values(row!);

    expect((await access(late.cookie)).outcome).toBe('change_password');
    expect(await startEnrolment(late.token, PASSWORD)).toMatchObject({ ok: false, reason: 'change_password' });
    expect(await changeOwnPassword(late.token, PASSWORD, 'a brand new password')).toMatchObject({ ok: false, reason: 'wrong_password' });
    expect((await signInResponse(target.email, PASSWORD)).status).toBe(401);
    expect(await db.select().from(twoFactors).where(eq(twoFactors.userId, target.id))).toHaveLength(0);
  });

  it('keeps it and the password when the audit entry cannot be written', async () => {
    const owner = viewerOf(await addPerson('owner'));
    const target = await addPerson('manager');
    await allowedSession(target);
    const before = (await credentialOf(target.id)).password;
    await db.execute(sql`insert into test_audit_failures (match) values (${target.id})`);
    await expect(resetAuthenticator(owner, { userId: target.id })).rejects.toThrow();
    expect((await credentialOf(target.id)).password).toBe(before);
    expect(await db.select().from(twoFactors).where(eq(twoFactors.userId, target.id))).toHaveLength(1);
    expect(await sessionsOf(target.id)).toHaveLength(1);
  });
});

describe('the audit log', () => {
  it('refuses details that look like a password, code, secret, token or hash', async () => {
    const person = await addPerson('catalog_editor');
    for (const key of ['password', 'temporaryPassword', 'code', 'backupCode', 'secret', 'token', 'sessionToken', 'hash', 'otp']) {
      await expect(
        db.transaction((tx) =>
          recordAudit(tx, { userId: person.id, action: 'staff.role_changed', entityType: 'user', entityId: person.id, details: { [key]: 'x' } }),
        ),
      ).rejects.toThrow(/must not hold/);
    }
    expect(await auditFor(person.id)).toHaveLength(0);
  });

  it('every staff change leaves exactly one entry, by the Owner, about the person', async () => {
    const ownerRow = await addPerson('owner');
    const owner = viewerOf(ownerRow);
    const added = ok(await addStaff(owner, { name: 'Life Cycle', email: email('cycle'), role: 'catalog_editor' }));
    secretValues.add(added.temporaryPassword);
    ok(await setRole(owner, { userId: added.userId, role: 'manager' }));
    secretValues.add(ok(await resetPassword(owner, { userId: added.userId })).temporaryPassword);
    secretValues.add(ok(await resetAuthenticator(owner, { userId: added.userId })).temporaryPassword);
    ok(await setActive(owner, { userId: added.userId, active: false }));
    ok(await setActive(owner, { userId: added.userId, active: true }));
    const entries = await auditFor(added.userId);
    expect(entries.map((e) => e.action)).toEqual([
      'staff.added',
      'staff.role_changed',
      'staff.password_reset',
      'staff.authenticator_reset',
      'staff.deactivated',
      'staff.reactivated',
    ]);
    for (const entry of entries) expect(entry).toMatchObject({ userId: ownerRow.id, entityType: 'user', entityId: added.userId });
    const ids = entries.map((e) => e.id);
    expect(await db.select().from(auditLogs).where(inArray(auditLogs.id, ids))).toHaveLength(6);
  });
});

describe('listStaff', () => {
  it('lists admin people for an Owner, with what still needs doing and nothing secret', async () => {
    const owner = await addPerson('owner');
    const manager = await addPerson('manager', { mustChangePassword: true });
    const gone = await addPerson('catalog_editor', { active: false });
    const outsider = await addPerson('support');
    await allowedSession(owner);

    const result = await listStaff(viewerOf(owner));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byId = new Map(result.people.map((p) => [p.id, p]));
    expect(byId.get(owner.id)).toEqual({
      id: owner.id,
      name: owner.name,
      email: owner.email,
      role: 'owner',
      active: true,
      mustChangePassword: false,
      authenticatorSetUp: true,
    });
    expect(byId.get(manager.id)).toMatchObject({ mustChangePassword: true, authenticatorSetUp: false });
    expect(byId.get(gone.id)).toMatchObject({ active: false });
    expect(byId.has(outsider.id)).toBe(false);
  });

  it('refuses anyone who is not an active Owner, whatever the viewer says', async () => {
    const manager = await addPerson('manager');
    const former = await addPerson('owner', { active: false });
    for (const viewer of [viewerOf(manager), { ...viewerOf(manager), role: 'owner' as const }, viewerOf(former)]) {
      expect(await listStaff(viewer)).toMatchObject({ ok: false, reason: 'forbidden' });
    }
  });
});
