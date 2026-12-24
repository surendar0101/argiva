import { ConfigError, loadDatabaseUrl } from '@argiva/config';
import { getDb, users } from '@argiva/db';
import { asc, eq } from 'drizzle-orm';
import { isIP } from 'node:net';
import { recordAudit, type AuditAction, type AuditDetails, type AuditTransaction } from './audit';
import {
  applyAuthenticatorReset,
  applyPasswordReset,
  checkEmail,
  checkName,
  countActiveOwners,
  hashTemporaryPassword,
  insertPerson,
  newTemporaryPassword,
  takeStaffLock,
} from './staff';

/**
 * The owner command (`pnpm owner-account create|reset-password|reset-code --email <email> [--name <name>]`;
 * not named `owner`, because pnpm 12 hands a bare `pnpm owner` to `npm owner`),
 * run by the owner against the database they intend. It creates the first Owner, or resets an
 * Owner's password or authenticator when nobody can sign in to do it from the admin.
 *
 * It needs DATABASE_URL only (no sign-in secret or other settings), prints the database's host and
 * name (never the user name or password) before acting, and prints a temporary password once.
 * Every action takes the same staff lock and row locks as the admin's staff tools, and is audited.
 */

export const USAGE = 'Usage: pnpm owner-account create|reset-password|reset-code --email <email> [--name <name>]';

type Command = 'create' | 'reset-password' | 'reset-code';
const COMMANDS: ReadonlySet<string> = new Set<Command>(['create', 'reset-password', 'reset-code']);

export interface OwnerArgs {
  command: Command;
  email: string;
  name?: string;
}

export class UsageError extends Error {}

/** Parses the arguments; a leading `--` (as pnpm may pass it on) is ignored. */
export function parseOwnerArgs(argv: readonly string[]): OwnerArgs {
  const args = argv[0] === '--' ? argv.slice(1) : [...argv];
  const [command, ...rest] = args;
  if (!command || !COMMANDS.has(command)) throw new UsageError(USAGE);
  const options: Record<string, string> = {};
  for (let i = 0; i < rest.length; i += 2) {
    const flag = rest[i]!;
    const value = rest[i + 1];
    if ((flag !== '--email' && flag !== '--name') || value === undefined || value.startsWith('--')) throw new UsageError(USAGE);
    options[flag.slice(2)] = value;
  }
  if (!options.email) throw new UsageError(USAGE);
  return { command: command as Command, email: options.email, ...(options.name !== undefined ? { name: options.name } : {}) };
}

/** The connection settings postgres.js actually uses (its parse, not the URL class's). */
export interface ClientTarget {
  host: readonly string[];
  port: readonly number[];
  database: string;
}

/**
 * `host:port/name` of where the client connects, never the user name or password. Uses
 * postgres.js's own reading of the address, so `?host=`, several hosts and socket folders are
 * shown as they are used.
 */
export function describeTarget(target: ClientTarget): string {
  const hosts = target.host.map((host, i) => {
    if (host.startsWith('/')) return `${host} (socket)`;
    const name = host.includes(':') ? `[${host}]` : host;
    return `${name}:${target.port[i] ?? target.port[0] ?? 5432}`;
  });
  return `${hosts.join(',')}/${target.database}`;
}

/** Only a short error code (such as ECONNREFUSED or 28P01) is ever printed, never a message. */
const plainCode = (error: unknown): string | null => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code) ? code : null;
};

const UNUSABLE_ADDRESS =
  'DATABASE_URL is not a usable address. Check it (special characters in the user name or password must be percent-encoded), then run this again.';

/**
 * First guard, on the raw text: postgres.js (4.0.0) ends the user-and-host part at the first `/`
 * or `?`, so an unencoded `/` or `?` in the user name or password would put password text into the
 * host, port or database name (and send it to DNS). An `@` after the first `/`, `?` or `#` means
 * exactly that. `#` is included because every other URL reader ends there too. Percent-encoded
 * characters (`%2F`, `%3F`, `%23`, `%40`) are unaffected.
 */
export function userInfoSpills(url: string): boolean {
  const start = url.indexOf('://');
  if (start === -1) return true;
  const rest = url.slice(start + 3);
  const end = rest.search(/[/?#]/);
  return end !== -1 && rest.includes('@', end);
}

const HOST_NAME = /^(?=.{1,253}$)[A-Za-z0-9_](?:[A-Za-z0-9_-]*[A-Za-z0-9_])?(?:\.[A-Za-z0-9_](?:[A-Za-z0-9_-]*[A-Za-z0-9_])?)*$/;
const SOCKET_PATH = /^\/[A-Za-z0-9._/-]*$/;
const DATABASE_NAME = /^[^\s@:/?#]+$/;

/**
 * Second guard, on what postgres.js read: print and connect only when every host is a plain host
 * name, an IP address or a socket folder, every port is 1 to 65535 and the database name has no
 * `@`, `:`, `/`, `?`, `#` or spaces. Anything else may hold part of a misread password.
 */
export function targetIsPlain(target: ClientTarget): boolean {
  if (target.host.length === 0 || typeof target.database !== 'string' || !DATABASE_NAME.test(target.database)) return false;
  const hostsOk = target.host.every(
    (host) => typeof host === 'string' && (isIP(host) !== 0 || SOCKET_PATH.test(host) || HOST_NAME.test(host)),
  );
  const portsOk = target.port.every((port) => Number.isInteger(port) && port >= 1 && port <= 65535);
  return hostsOk && portsOk;
}

export type OwnerOutcome = { ok: true; lines: string[] } | { ok: false; message: string };

type Database = ReturnType<typeof getDb>;

export async function runOwnerAction(db: Database, args: OwnerArgs): Promise<OwnerOutcome> {
  const email = checkEmail(args.email);
  if (!email) return { ok: false, message: 'That email address does not look right.' };
  if (args.command === 'create') {
    const name = checkName(args.name);
    if (!name) return { ok: false, message: `Give the Owner's name with --name.\n${USAGE}` };
    return createOwner(db, email, name);
  }
  return resetOwner(db, email, args.command);
}

async function createOwner(db: Database, email: string, name: string): Promise<OwnerOutcome> {
  const temporaryPassword = newTemporaryPassword();
  const hash = await hashTemporaryPassword(temporaryPassword);
  return db.transaction(async (tx): Promise<OwnerOutcome> => {
    await takeStaffLock(tx);
    if ((await countActiveOwners(tx)) > 0) {
      return {
        ok: false,
        message: 'An active Owner already exists. Add people from the admin, or reset that Owner with reset-password or reset-code.',
      };
    }
    const id = await insertPerson(tx, { name, email, role: 'owner', hash });
    if (!id) return { ok: false, message: 'Someone with this email has already been added.' };
    await audit(tx, 'owner_command.owner_created', id);
    return {
      ok: true,
      lines: [
        `Owner created: ${email}`,
        `Temporary password (shown once): ${temporaryPassword}`,
        'Sign in at /admin with it. You will choose a new password, then set up an authenticator app.',
      ],
    };
  });
}

async function resetOwner(db: Database, email: string, command: 'reset-password' | 'reset-code'): Promise<OwnerOutcome> {
  const temporaryPassword = newTemporaryPassword();
  const hash = await hashTemporaryPassword(temporaryPassword);
  return db.transaction(async (tx): Promise<OwnerOutcome> => {
    await takeStaffLock(tx);
    // The person's row first (the lock order), then their sessions, authenticator or password.
    const [person] = await tx
      .select({ id: users.id, role: users.role, active: users.active })
      .from(users)
      .where(eq(users.email, email))
      .orderBy(asc(users.id))
      .limit(1)
      .for('no key update');
    if (!person) return { ok: false, message: 'No account has this email.' };
    if (person.role !== 'owner') return { ok: false, message: 'This account is not an Owner. The Owner resets other people from the admin.' };
    if (!person.active) {
      return { ok: false, message: 'This Owner is deactivated. Another Owner can reactivate them, or use create if no Owner is active.' };
    }
    if (command === 'reset-password') {
      await applyPasswordReset(tx, person.id, hash);
      await audit(tx, 'owner_command.password_reset', person.id);
      return {
        ok: true,
        lines: [
          `Password reset for ${email}. Their sessions have ended.`,
          `Temporary password (shown once): ${temporaryPassword}`,
          'They must choose a new one at next sign-in.',
        ],
      };
    }
    await applyAuthenticatorReset(tx, person.id, hash);
    await audit(tx, 'owner_command.authenticator_reset', person.id, { withTemporary: true });
    return {
      ok: true,
      lines: [
        `Authenticator removed for ${email}. Their old password no longer works and their sessions have ended.`,
        `Temporary password (shown once): ${temporaryPassword}`,
        'At next sign-in they must choose a new password, then set up an authenticator app.',
      ],
    };
  });
}

const audit = (tx: AuditTransaction, action: AuditAction, userId: string, details: AuditDetails = {}) =>
  recordAudit(tx, { userId: null, action, entityType: 'user', entityId: userId, details: { via: 'owner_command', ...details } });

/**
 * What the script runs. Returns the exit code; prints to the given streams. Nothing it prints is
 * ever an error object or message: those can carry the database address and its password.
 */
export async function ownerCommand(
  argv: readonly string[],
  io: { out: (line: string) => void; err: (line: string) => void },
  env?: Record<string, string | undefined>,
): Promise<number> {
  let args: OwnerArgs;
  try {
    args = parseOwnerArgs(argv);
  } catch {
    io.err(USAGE);
    return 1;
  }

  let url: string;
  try {
    url = env ? loadDatabaseUrl(env) : loadDatabaseUrl();
  } catch (error) {
    const missing = error instanceof ConfigError && error.problems.some((p) => p.endsWith('is not set'));
    io.err(missing ? 'DATABASE_URL is not set. Set it to the database you mean to change, then run this again.' : UNUSABLE_ADDRESS);
    return 1;
  }

  if (userInfoSpills(url)) {
    io.err(UNUSABLE_ADDRESS);
    return 1;
  }
  let db: Database;
  let client: { options: ClientTarget; end: () => Promise<void> };
  try {
    // postgres.js connects lazily: building the client reads the address but opens nothing.
    db = getDb(url);
    client = (db as unknown as { $client: typeof client }).$client;
  } catch {
    io.err(UNUSABLE_ADDRESS);
    return 1;
  }
  let plain = false;
  try {
    plain = targetIsPlain(client.options);
  } catch {
    plain = false;
  }
  if (!plain) {
    await client.end().catch(() => undefined);
    io.err(UNUSABLE_ADDRESS);
    return 1;
  }
  io.out(`Database: ${describeTarget(client.options)}`);

  try {
    const outcome = await runOwnerAction(db, args);
    if (!outcome.ok) {
      io.err(outcome.message);
      return 1;
    }
    for (const line of outcome.lines) io.out(line);
    return 0;
  } catch (error) {
    const code = plainCode(error);
    io.err(`The command failed${code ? ` (${code})` : ''}. Nothing was changed.`);
    return 1;
  } finally {
    await client.end().catch(() => undefined);
  }
}
