/**
 * Admin accounts for the browser tests, written straight into a test database. The database is
 * only ever opened through `openTestDatabase`, which refuses anything but a local `_e2e` one.
 * Every password and authenticator secret here is for tests only.
 */
import { accounts, twoFactors, users } from '@argiva/db';
import * as schema from '@argiva/db';
import type { AdminRole } from '@argiva/domain';
import { createOTP } from '@better-auth/utils/otp';
import { hashPassword, symmetricEncrypt } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomBytes, randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { assertTestDatabaseUrl } from './database-guard';
import { databaseUrl, FULL_DATABASE } from './databases.mjs';
import { E2E_AUTH_SECRET } from './test-settings.mjs';

/** A test database (the full shop's unless another is named), and how to close it. */
export function openTestDatabase(name: string = FULL_DATABASE) {
  const url = databaseUrl(name);
  assertTestDatabaseUrl(url);
  const client = postgres(url, { max: 2, onnotice: () => {} });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}

export type TestDatabase = ReturnType<typeof openTestDatabase>['db'];

export interface TestPerson {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  password: string;
  /** The authenticator secret, when one is set up. */
  secret?: string;
}

export interface NewPerson {
  role: AdminRole;
  name: string;
  email: string;
  password: string;
  /** Leave out for someone who has not set up an authenticator. */
  secret?: string;
  /** The password is a temporary one that must be changed. */
  temporary?: boolean;
}

export async function addPerson(db: TestDatabase, person: NewPerson): Promise<TestPerson> {
  const { secret, temporary = false, ...who } = person;
  const hash = await hashPassword(who.password);
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id,
      name: who.name,
      email: who.email,
      role: who.role,
      emailVerified: !temporary,
      mustChangePassword: temporary,
      // As the app leaves it: `twoFactorEnabled` stays off, so the library adds no challenge of
      // its own. The confirmed row below is what the app's own code step reads.
    });
    await tx.insert(accounts).values({ accountId: id, providerId: 'credential', userId: id, password: hash });
    if (secret !== undefined) {
      await tx.insert(twoFactors).values({
        userId: id,
        secret: await symmetricEncrypt({ key: E2E_AUTH_SECRET, data: secret }),
        backupCodes: await symmetricEncrypt({ key: E2E_AUTH_SECRET, data: JSON.stringify(['e2eon-lyAAA']) }),
        verified: true,
      });
    }
  });
  return { ...who, id, ...(secret === undefined ? {} : { secret }) };
}

/** Someone no other test uses, so sign-in locks and per-person limits are never shared. */
export function addOwnPerson(
  db: TestDatabase,
  role: AdminRole,
  options: { authenticator?: boolean; temporary?: boolean } = {},
): Promise<TestPerson> {
  const tag = randomBytes(6).toString('hex');
  const { authenticator = true, temporary = false } = options;
  return addPerson(db, {
    role,
    name: `Test ${role} ${tag}`,
    email: `${role}-${tag}@e2e.argiva.test`,
    password: `e2e-only-password-${tag}`,
    temporary,
    ...(authenticator ? { secret: `e2eOnlySecret${randomBytes(10).toString('hex')}` } : {}),
  });
}

/** The three people `prepare-database.ts` adds, for tests that only look and for trying by hand. */
export const SEEDED_PEOPLE = {
  owner: {
    role: 'owner',
    name: 'Seeded Owner',
    email: 'owner@e2e.argiva.test',
    password: 'e2e-only-owner-password',
    secret: 'e2eOnlyOwnerAuthenticatorSecret1',
  },
  manager: {
    role: 'manager',
    name: 'Seeded Manager',
    email: 'manager@e2e.argiva.test',
    password: 'e2e-only-manager-password',
    secret: 'e2eOnlyManagerAuthenticatorSec1',
  },
  editor: {
    role: 'catalog_editor',
    name: 'Seeded Editor',
    email: 'editor@e2e.argiva.test',
    password: 'e2e-only-editor-password',
    secret: 'e2eOnlyEditorAuthenticatorSecre1',
  },
} as const satisfies Record<string, NewPerson>;

export async function personByEmail(db: TestDatabase, email: string): Promise<{ id: string }> {
  const [person] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!person) throw new Error('This person is not in the test database. Run the tests with `pnpm e2e`.');
  return person;
}

/** The code the person's authenticator app would show now. The app accepts one step either side. */
export const codeFor = (secret: string | Uint8Array): Promise<string> => createOTP(secret).totp();
