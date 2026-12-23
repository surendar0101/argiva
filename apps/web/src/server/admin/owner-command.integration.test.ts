// Runs the real owner command (scripts/owner.ts) against the throwaway Postgres (pnpm test:integration).
import { accounts, auditLogs, closeDb, getDb, sessions, twoFactors, users } from '@argiva/db';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { integrationDatabaseUrl } from '../../../test/integration-database';

const appRoot = fileURLToPath(new URL('../../../', import.meta.url));
const script = fileURLToPath(new URL('../../../scripts/owner.ts', import.meta.url));
const db = getDb();

let counter = 0;
const email = (label: string) => `owner-cmd-${label}-${++counter}@example.test`;

/** Runs the command with only the given settings (no AUTH_SECRET, APP_ENV or anything else). */
function owner(args: string[], env: Record<string, string> = { DATABASE_URL: integrationDatabaseUrl }) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', script, ...args], {
    cwd: appRoot,
    encoding: 'utf8',
    timeout: 30_000,
    // Nothing from this process's environment: the command gets exactly these settings.
    env: env as unknown as NodeJS.ProcessEnv,
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '', output: `${result.stdout}\n${result.stderr}` };
}

const passwordIn = (stdout: string) => /Temporary password \(shown once\): (\S+)/.exec(stdout)?.[1];
const userByEmail = async (address: string) => (await db.select().from(users).where(eq(users.email, address)))[0];
const hashOf = async (id: string) =>
  (await db.select().from(accounts).where(and(eq(accounts.userId, id), eq(accounts.providerId, 'credential'))))[0]?.password;
const DB_PASSWORD = new URL(integrationDatabaseUrl).password;
const DATABASE_LINE = `Database: ${new URL(integrationDatabaseUrl).host}${new URL(integrationDatabaseUrl).pathname}`;

beforeAll(async () => {
  // "create" only works while there is no active Owner.
  await db.update(users).set({ active: false }).where(eq(users.role, 'owner'));
});

afterAll(async () => {
  await closeDb();
});

describe('the owner command', () => {
  it('is runnable from the repository root and from apps/web', () => {
    const root = JSON.parse(readFileSync(new URL('../../../../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    const web = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    expect(web.scripts['owner-account']).toBe('tsx scripts/owner.ts');
    expect(root.scripts['owner-account']).toBe('pnpm --filter @argiva/web run owner-account');
    // A bare `pnpm owner` is pnpm's hand-over to `npm owner` (package maintainers), so no script may use that name.
    expect(root.scripts.owner).toBeUndefined();
    expect(web.scripts.owner).toBeUndefined();
  });

  it('refuses with a plain message when DATABASE_URL is missing', () => {
    const result = owner(['create', '--email', email('nodb'), '--name', 'No Database'], {});
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('DATABASE_URL is not set');
    expect(result.output).not.toMatch(/\n\s+at /); // no stack trace
  });

  describe('never shows the database password, whatever the address', () => {
    const SECRET = 's3cret-not-shown';
    const cases: Record<string, string> = {
      // postgres.js accepts several hosts; the URL class does not.
      'several hosts': `postgres://someone:${SECRET}@127.0.0.1:1,127.0.0.1:2/argiva_nowhere`,
      'a socket folder': `postgres://someone:${SECRET}@/argiva_nowhere?host=/nonexistent/socket-dir`,
      'a port that is not a number': `postgres://someone:${SECRET}@127.0.0.1:notaport/argiva_nowhere`,
      'an IPv6 address with a bad port': `postgres://someone:${SECRET}@[::1]:99999999/argiva_nowhere`,
      'stray characters': `postgres://someone:${SECRET}@exa mple^.invalid:5432/argiva%zz`,
    };
    for (const [name, url] of Object.entries(cases)) {
      it(`${name}: exits 1 with a plain message`, () => {
        const result = owner(['reset-code', '--email', email('nowhere')], { DATABASE_URL: url });
        expect(result.status, result.output).toBe(1);
        expect(result.output).not.toContain(SECRET);
        expect(result.output).not.toContain(encodeURIComponent(SECRET));
        expect(result.output).not.toMatch(/\n\s+at /); // no stack trace
        expect(result.output).not.toMatch(/ERR_INVALID_URL|input:/);
      });
    }
  });

  describe('refuses a password with unencoded / ? # before printing or connecting', () => {
    // postgres.js ends the user-and-host part at the first / or ?, so password text would be read
    // as the host, port or database name (and the host sent to DNS).
    const LEFT = 'ZZLEFTHALF';
    const RIGHT = 'ZZRIGHTHALF';
    const cases: Record<string, string> = {
      'a / in the password': `postgres://nouser.invalid:${LEFT}/${RIGHT}@127.0.0.1:1/argiva_x`,
      'a / after a numeric start (read as a port)': `postgres://nouser.invalid:1/${RIGHT}@127.0.0.1:1/argiva_x`,
      'a ? in the password': `postgres://nouser.invalid:${LEFT}?${RIGHT}@127.0.0.1:1/argiva_x`,
      'a ? after a numeric start (read as a port)': `postgres://user:123?${RIGHT}@127.0.0.1:1/argiva_x`,
      'a / and a ? in the password': `postgres://user:${LEFT}/?${RIGHT}@127.0.0.1:1/argiva_x`,
      'a / in the user name': `postgres://${LEFT}/x:${RIGHT}@127.0.0.1:1/argiva_x`,
      'a # then a / in the password': `postgres://user:${LEFT}#/${RIGHT}@127.0.0.1:1/argiva_x`,
      'no host, socket in the query': `postgres://user:${LEFT}/${RIGHT}@/argiva_x?host=/nonexistent/socket-dir`,
      'a : in a host name': `postgres://user@${LEFT}:${RIGHT}:5432/argiva_x`,
      'an @ in the database name': `postgres://user:pw@127.0.0.1:1/${LEFT}@${RIGHT}`,
    };
    for (const [name, url] of Object.entries(cases)) {
      it(`${name}: fixed message, nothing printed from the address, no connection`, () => {
        const result = owner(['reset-code', '--email', email('unencoded')], { DATABASE_URL: url });
        expect(result.status, result.output).toBe(1);
        expect(result.stderr).toContain('DATABASE_URL is not a usable address');
        for (const part of [LEFT, RIGHT, 'nouser.invalid', '123']) expect(result.output, part).not.toContain(part);
        expect(result.stdout).not.toContain('Database:');
        // A connection attempt would end in "The command failed (ECONNREFUSED/ENOTFOUND...)".
        expect(result.output).not.toContain('The command failed');
      });
    }
  });

  describe('a percent-encoded password with special characters still works', () => {
    const ROLE = 'argiva_t7_special';
    const PASSWORD = 'pa/ss?wo#rd@x:y%z s';
    beforeAll(async () => {
      await db.execute(sql.raw(`do $$ begin create role ${ROLE} login password '${PASSWORD}'; exception when duplicate_object then alter role ${ROLE} login password '${PASSWORD}'; end $$`));
      await db.execute(sql.raw(`grant all on all tables in schema public to ${ROLE}`));
    });
    afterAll(async () => {
      await db.execute(sql.raw(`drop owned by ${ROLE}`));
      await db.execute(sql.raw(`drop role if exists ${ROLE}`));
    });

    it('connects and signs in to the database with it', () => {
      const real = new URL(integrationDatabaseUrl);
      const url = `postgres://${ROLE}:${encodeURIComponent(PASSWORD)}@${real.host}${real.pathname}`;
      const result = owner(['reset-code', '--email', email('encoded')], { DATABASE_URL: url });
      expect(result.stdout).toContain(`Database: ${real.host}${real.pathname}`);
      // Reached the users table as that role.
      expect(result.stderr, result.output).toContain('No account has this email');
      expect(result.output).not.toContain(PASSWORD);
      expect(result.output).not.toContain(encodeURIComponent(PASSWORD));
    });
  });

  it('prints the host actually used when the address names it with ?host=', () => {
    const real = new URL(integrationDatabaseUrl);
    const url = `postgres://${real.username}:${real.password}@ignored.invalid${real.pathname}?host=${real.hostname}&port=${real.port || '5432'}`;
    const result = owner(['reset-code', '--email', email('nobody-host')], { DATABASE_URL: url });
    expect(result.stdout).toContain(`Database: ${real.hostname}:${real.port || '5432'}${real.pathname}`);
    expect(result.stdout).not.toContain('ignored.invalid');
    // It really connected there: the refusal comes from the database lookup.
    expect(result.stderr).toContain('No account has this email');
    expect(result.output).not.toContain(real.password);
  });

  it('accepts the arguments with or without a leading --', () => {
    for (const args of [['reset-code', '--email', email('plain')], ['--', 'reset-code', '--email', email('dashes')]]) {
      const result = owner(args);
      expect(result.stderr, args.join(' ')).toContain('No account has this email');
    }
  });

  it('refuses unknown commands and missing arguments with the usage', () => {
    for (const args of [[], ['launch'], ['create'], ['create', '--email'], ['reset-password', '--name', 'X'], ['create', '--email', 'a@b.test', '--bogus', 'x']]) {
      const result = owner(args);
      expect(result.status, args.join(' ')).toBe(1);
      expect(result.stderr, args.join(' ')).toContain('Usage: pnpm owner-account create|reset-password|reset-code --email <email> [--name <name>]');
    }
  });

  it('create: prints the database, makes the Owner and shows the password once', async () => {
    const address = email('first');
    const result = owner(['--', 'create', '--email', `  ${address.toUpperCase()} `, '--name', 'First Owner']);
    expect(result.status, result.output).toBe(0);
    expect(result.stdout).toContain(DATABASE_LINE);
    expect(result.output).not.toContain(DB_PASSWORD);
    expect(result.output).not.toContain('postgres:');
    const password = passwordIn(result.stdout)!;
    expect(password.length).toBeGreaterThanOrEqual(12);
    expect(result.stdout.split(password)).toHaveLength(2); // printed exactly once

    const person = (await userByEmail(address))!;
    expect(person).toMatchObject({ name: 'First Owner', role: 'owner', active: true, mustChangePassword: true, emailVerified: false });
    expect(person.twoFactorEnabled).not.toBe(true);
    expect(await verifyPassword({ hash: (await hashOf(person.id))!, password })).toBe(true);
    const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, person.id));
    expect(entry).toMatchObject({ userId: null, action: 'owner_command.owner_created', entityType: 'user' });
    expect(JSON.stringify(entry)).not.toContain(password);
  });

  it('create: refused while an active Owner exists', async () => {
    const address = email('second');
    const result = owner(['create', '--email', address, '--name', 'Second Owner']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('An active Owner already exists');
    expect(await userByEmail(address)).toBeUndefined();
  });

  it('create: needs a name', () => {
    const result = owner(['create', '--email', email('noname')]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('--name');
  });

  it('reset-password: gives an Owner a new temporary password, ends sessions and clears the lock', async () => {
    const [person] = await db
      .insert(users)
      .values({ email: email('reset'), name: 'Reset Owner', role: 'owner', active: false, failedSignInCount: 5 })
      .returning();
    await db.insert(accounts).values({ userId: person!.id, providerId: 'credential', accountId: person!.id, password: await hashPassword('old password here') });
    await db.insert(sessions).values({ token: `cmd-${counter}`, userId: person!.id, expiresAt: new Date(Date.now() + 60_000) });
    // Deactivated Owners are refused (reactivate them from the admin, or use create when none is active).
    expect(owner(['reset-password', '--email', person!.email]).stderr).toContain('deactivated');
    await db.update(users).set({ active: true }).where(eq(users.id, person!.id));

    const result = owner(['reset-password', '--email', person!.email.toUpperCase()]);
    expect(result.status, result.output).toBe(0);
    expect(result.stdout).toContain(DATABASE_LINE);
    const password = passwordIn(result.stdout)!;
    expect(await verifyPassword({ hash: (await hashOf(person!.id))!, password })).toBe(true);
    expect((await userByEmail(person!.email))!).toMatchObject({ mustChangePassword: true, failedSignInCount: 0, signInLockedUntil: null });
    expect(await db.select().from(sessions).where(eq(sessions.userId, person!.id))).toHaveLength(0);
    const actions = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, person!.id))).map((e) => e.action);
    expect(actions).toEqual(['owner_command.password_reset']);
  });

  it('reset-code: removes an Owner authenticator, gives a new temporary password and ends their sessions', async () => {
    const [person] = await db.insert(users).values({ email: email('code'), name: 'Code Owner', role: 'owner' }).returning();
    await db.insert(accounts).values({ userId: person!.id, providerId: 'credential', accountId: person!.id, password: await hashPassword('old password here') });
    await db.insert(twoFactors).values({ userId: person!.id, secret: 'unused', backupCodes: 'unused', verified: true });
    await db.insert(sessions).values({ token: `cmd-code-${counter}`, userId: person!.id, expiresAt: new Date(Date.now() + 60_000) });
    const result = owner(['reset-code', '--email', person!.email]);
    expect(result.status, result.output).toBe(0);
    const password = passwordIn(result.stdout)!;
    expect(result.stdout.split(password)).toHaveLength(2); // printed exactly once
    expect(await verifyPassword({ hash: (await hashOf(person!.id))!, password })).toBe(true);
    expect((await userByEmail(person!.email))!).toMatchObject({ mustChangePassword: true });
    expect(await db.select().from(twoFactors).where(eq(twoFactors.userId, person!.id))).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.userId, person!.id))).toHaveLength(0);
    const entries = await db.select().from(auditLogs).where(eq(auditLogs.entityId, person!.id));
    expect(entries.map((e) => e.action)).toEqual(['owner_command.authenticator_reset']);
    expect(entries[0]!.details).toEqual({ via: 'owner_command', withTemporary: true });
  });

  it('resets work on Owner accounts only, and refuse unknown emails', async () => {
    const [manager] = await db.insert(users).values({ email: email('manager'), name: 'Manager', role: 'manager' }).returning();
    await db.insert(accounts).values({ userId: manager!.id, providerId: 'credential', accountId: manager!.id, password: await hashPassword('manager password') });
    const before = await hashOf(manager!.id);
    for (const command of ['reset-password', 'reset-code']) {
      const refused = owner([command, '--email', manager!.email]);
      expect(refused.status).toBe(1);
      expect(refused.stderr).toContain('not an Owner');
      const unknown = owner([command, '--email', email('nobody')]);
      expect(unknown.status).toBe(1);
      expect(unknown.stderr).toContain('No account has this email');
    }
    expect(await hashOf(manager!.id)).toBe(before);
  });
});
