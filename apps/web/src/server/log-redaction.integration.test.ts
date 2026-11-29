// Runs against the throwaway Postgres prepared by test/integration-database.ts (pnpm test:integration).
// A failed query's error carries every value it was sent: session tokens, password hashes, typed
// email addresses. None of them may be written to the server log.
import { accounts, closeDb, getDb, sessions, users } from '@argiva/db';
import { hashPassword } from 'better-auth/crypto';
import { eq, sql } from 'drizzle-orm';
import { inspect } from 'node:util';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { redactServerLogs } from '../instrumentation-node';
import { getAuth } from './auth/auth';
import { checkAdminAccess } from './auth/guard';
import { changeOwnPassword } from './auth/password';

const BASE = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';
const NEW_PASSWORD = 'a much better passphrase';
const db = getDb();
const auth = getAuth();

let counter = 0;

function request(path: string, body: unknown, cookie?: string): Promise<Response> {
  counter += 1;
  return auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: 'POST',
      headers: {
        origin: BASE,
        'content-type': 'application/json',
        'x-forwarded-for': `10.81.0.${counter}`,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

async function signedInPerson(options: { mustChangePassword: boolean }) {
  counter += 1;
  const email = `log-${counter}@example.test`;
  const [user] = await db
    .insert(users)
    .values({ email, name: 'Log Person', role: 'catalog_editor', mustChangePassword: options.mustChangePassword })
    .returning();
  const hash = await hashPassword(PASSWORD);
  await db.insert(accounts).values({ userId: user!.id, providerId: 'credential', accountId: user!.id, password: hash });
  const response = await request('/sign-in/email', { email, password: PASSWORD });
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0]!)
    .find((c) => c.startsWith('better-auth.session_token='))!;
  const token = decodeURIComponent(cookie.split('=')[1]!).split('.')[0]!;
  return { id: user!.id, email, hash, cookie, token };
}

/** Everything written to the log, hidden properties included. */
let written: string[] = [];
const original = { error: console.error, warn: console.warn, log: console.log };

beforeAll(async () => {
  await db.execute(sql`
    create or replace function test_fail_update() returns trigger language plpgsql as $$
    begin
      raise exception 'refused by the test: %', new.password;
    end $$`);
});

beforeEach(() => {
  written = [];
  const sink = (...args: unknown[]) => {
    written.push(inspect(args, { depth: 30, showHidden: true, breakLength: Infinity, maxStringLength: Infinity }));
  };
  console.error = sink;
  console.warn = sink;
  console.log = sink;
  redactServerLogs();
});

afterEach(async () => {
  Object.assign(console, original);
  vi.restoreAllMocks();
  await db.execute(sql`drop trigger if exists test_fail_update on accounts`);
});

afterAll(async () => {
  await db.execute(sql`drop function if exists test_fail_update()`);
  await closeDb();
});

/** Runs the work while a table is missing. */
async function without<T>(table: 'two_factors' | 'sessions' | 'users', work: () => Promise<T>): Promise<T> {
  await db.execute(sql.raw(`alter table ${table} rename to ${table}_away`));
  try {
    return await work();
  } finally {
    await db.execute(sql.raw(`alter table ${table}_away rename to ${table}`));
  }
}

/** The error a call ends in, written to the log as the server would write it. */
async function logFailureOf(work: () => Promise<unknown>): Promise<{ thrown: string; log: string }> {
  try {
    await work();
  } catch (error) {
    const thrown = inspect(error, { depth: 30, showHidden: true, breakLength: Infinity, maxStringLength: Infinity });
    console.error(error);
    return { thrown, log: written.join('\n') };
  }
  throw new Error('expected the database to fail');
}

function expectNoValues(log: string, ...values: string[]) {
  for (const value of values) expect(log).not.toContain(value);
  expect(log).not.toMatch(/params: (?!\[removed\])|parameters|detail:/);
}

describe('a database error while checking access', () => {
  it('logs the failed query, not the session token', async () => {
    const person = await signedInPerson({ mustChangePassword: false });
    const { thrown, log } = await without('two_factors', () =>
      logFailureOf(() => checkAdminAccess({ auth, db }, new Headers({ cookie: person.cookie }), 'pricing.view')),
    );

    expect(thrown).toContain(person.token);
    expectNoValues(log, person.token);
    expect(log).toContain('Database query failed:');
    expect(log).toContain('(code 42P01)');
  });

  it('logs no token when the sign-in library’s own session read fails', async () => {
    const person = await signedInPerson({ mustChangePassword: false });
    const { log } = await without('sessions', () =>
      logFailureOf(() => checkAdminAccess({ auth, db }, new Headers({ cookie: person.cookie }), 'pricing.view')),
    );

    expectNoValues(log, person.token);
    expect(log).toContain('Database query failed:');
  });
});

describe('a database error while changing one’s own password', () => {
  it('logs neither the new password’s hash nor the token when the write fails', async () => {
    const person = await signedInPerson({ mustChangePassword: true });
    await db.execute(sql`create trigger test_fail_update before update on accounts for each row execute function test_fail_update()`);
    const { thrown, log } = await logFailureOf(() => changeOwnPassword(person.token, PASSWORD, NEW_PASSWORD));

    // The new hash really is in the error: both as a parameter and in the database's message.
    const newHash = /refused by the test: ([0-9a-f]+:[0-9a-f]+)/.exec(thrown)?.[1];
    expect(newHash).toBeDefined();
    expect(newHash).not.toBe(person.hash);
    expectNoValues(log, newHash!, newHash!.split(':')[1]!, person.token, NEW_PASSWORD);
    expect(log).toContain('Database query failed: update "accounts"');
    expect(log).toContain('(code P0001)');
    expect(await db.select().from(sessions).where(eq(sessions.userId, person.id))).toHaveLength(1);
  });

  it('logs no token when a table is missing', async () => {
    const person = await signedInPerson({ mustChangePassword: false });
    const { thrown, log } = await without('two_factors', () =>
      logFailureOf(() => changeOwnPassword(person.token, PASSWORD, NEW_PASSWORD)),
    );

    expect(thrown).toContain(person.id);
    expectNoValues(log, person.token, person.id);
    expect(log).toContain('(code 42P01)');
  });
});

describe('what the sign-in library writes', () => {
  it('logs no typed email address when sign-in cannot reach the database', async () => {
    const typed = 'typed-by-mistake-secret@example.test';
    const response = await without('users', () => request('/sign-in/email', { email: typed, password: PASSWORD }));

    expect(response.status).toBe(500);
    expectNoValues(written.join('\n'), typed, PASSWORD);
    expect(written.join('\n')).toContain('Database query failed:');
  });

  it('takes the values out by itself, even without the console wrapper', async () => {
    Object.assign(console, original);
    const sink = vi.spyOn(console, 'error').mockImplementation(() => {});
    const typed = 'typed-without-wrapper@example.test';
    const error = await db
      .select()
      .from(users)
      .where(sql`${users.email} = ${typed} and no_such_column`)
      .then(
        () => undefined,
        (reason: unknown) => reason as Error,
      );
    const context = await auth.$context;
    context.logger.error(error!.message, error);

    const log = inspect(sink.mock.calls, { depth: 30, showHidden: true });
    expect(log).toContain('[Better Auth]');
    expect(log).toContain('Database query failed:');
    expect(log).not.toContain(typed);
  });

  it('logs only the code when a sign-in cannot be audited', async () => {
    const person = await signedInPerson({ mustChangePassword: false });
    await db.execute(sql`
      create or replace function test_refuse_log_audit() returns trigger language plpgsql as $$
      begin
        raise exception 'audit write refused by the test: %', new.user_id;
      end $$`);
    await db.execute(sql`create trigger test_refuse_log_audit before insert on audit_logs for each row execute function test_refuse_log_audit()`);
    written = [];
    try {
      const response = await request('/sign-in/email', { email: person.email, password: PASSWORD });
      expect(response.status).toBe(500);
    } finally {
      await db.execute(sql`drop trigger test_refuse_log_audit on audit_logs`);
      await db.execute(sql`drop function test_refuse_log_audit()`);
    }

    expectNoValues(written.join('\n'), person.id, person.email);
    const line = written.find((entry) => entry.includes('the audit entry could not be written'));
    expect(line).toContain('the audit entry could not be written (code P0001)');
    expect(line).not.toContain('Error:');
  });
});
