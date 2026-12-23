/**
 * What the built server writes when the database fails during an admin request. A failed query's
 * error carries every value it was sent (session tokens, password hashes, typed email addresses);
 * none of them may reach the server log. This starts its own server, reads its output, and breaks
 * its own database.
 */
import { sql } from 'drizzle-orm';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { enterCode, expect, heading, submitSignIn, test } from './admin-fixtures';
import { LOGS_DATABASE } from './databases.mjs';
import { LOGS_URL } from './test-settings.mjs';
import { addOwnPerson, codeFor, openTestDatabase, type TestDatabase } from './test-people';

let server: ChildProcess;
let output = '';

test.beforeAll(async () => {
  server = spawn(process.execPath, ['e2e/start-server.mjs', new URL(LOGS_URL).port, LOGS_DATABASE], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (chunk: Buffer) => (output += chunk.toString()));
  await expect
    .poll(async () => (await fetch(`${LOGS_URL}/api/ready`).catch(() => undefined))?.status, { timeout: 30_000 })
    .toBe(200);
});

test.afterAll(() => {
  server.kill();
});

/** Runs the work while a table is missing. */
async function without<T>(db: TestDatabase, table: 'two_factors' | 'users', work: () => Promise<T>): Promise<T> {
  await db.execute(sql.raw(`alter table ${table} rename to ${table}_away`));
  try {
    return await work();
  } finally {
    await db.execute(sql.raw(`alter table ${table}_away rename to ${table}`));
  }
}

/** What the server wrote while the work ran, once it has reported a failed query. */
async function writtenDuring(work: () => Promise<unknown>): Promise<string> {
  const from = output.length;
  await work();
  await expect.poll(() => output.slice(from), { timeout: 15_000 }).toMatch(/Failed query|Database query failed/);
  // Anything else about the same request follows at once.
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  return output.slice(from);
}

function expectNoValues(log: string, values: string[]) {
  for (const value of values) expect(log).not.toContain(value);
  // No parameter list, driver field or password hash in any form.
  expect(log).not.toMatch(/params:|parameters|detail:|args:|[0-9a-f]{32}:[0-9a-f]{64}/);
  expect(log).toContain('Database query failed:');
}

test('a failed database query leaves no token or parameter in the server output', async ({ page }) => {
  const { db, close } = openTestDatabase(LOGS_DATABASE);
  try {
    const owner = await addOwnPerson(db, 'owner');
    await submitSignIn(page, owner.email, owner.password);
    await enterCode(page, await codeFor(owner.secret!));
    await expect(heading(page, 'Today')).toBeVisible();
    const cookie = (await page.context().cookies()).find((c) => c.name === 'better-auth.session_token')!;
    const token = decodeURIComponent(cookie.value).split('.')[0]!;

    await test.step('while a page is drawn', async () => {
      const log = await without(db, 'two_factors', () => writtenDuring(() => page.goto('/admin')));
      expectNoValues(log, [token, owner.id, owner.email]);
      expect(log).toContain('(code 42P01)');
    });

    await test.step('in a route of the sign-in library', async () => {
      const typed = 'typed-into-the-email-box-secret@e2e.argiva.test';
      const log = await without(db, 'users', () =>
        writtenDuring(async () => {
          const response = await page.request.post('/api/auth/sign-in/email', {
            headers: { origin: LOGS_URL },
            data: { email: typed, password: 'typed-password-secret' },
          });
          expect(response.status()).toBe(500);
        }),
      );
      expectNoValues(log, [token, typed, 'typed-password-secret']);
    });

    await test.step('in a server action', async () => {
      const person = await addOwnPerson(db, 'catalog_editor', { authenticator: false, temporary: true });
      await page.context().clearCookies();
      await submitSignIn(page, person.email, person.password);
      await expect(page).toHaveURL(/\/admin\/change-password$/);
      const own = (await page.context().cookies()).find((c) => c.name === 'better-auth.session_token')!;
      const ownToken = decodeURIComponent(own.value).split('.')[0]!;
      // The database's own message repeats the new hash, as it can repeat any value of a row.
      await db.execute(sql`
        create function test_fail_password() returns trigger language plpgsql as $$
        begin
          raise exception 'refused by the test: %', new.password;
        end $$`);
      await db.execute(sql`create trigger test_fail_password before update on accounts for each row execute function test_fail_password()`);
      const next = 'a brand new password for the test';
      await page.getByLabel('Temporary password').fill(person.password);
      await page.getByLabel('New password', { exact: true }).fill(next);
      await page.getByLabel('New password again').fill(next);
      const log = await writtenDuring(() => page.getByRole('button', { name: 'Save new password' }).click());
      expectNoValues(log, [ownToken, person.id, next, person.password, 'refused by the test']);
      expect(log).toContain('(code P0001)');
    });
  } finally {
    await close();
  }
});
