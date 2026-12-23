import { accounts, getDb, sessions, twoFactors, users } from '@argiva/db';
import { can, type AdminRole } from '@argiva/domain';
import { generateRandomString, hashPassword } from 'better-auth/crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditAction, type AuditTransaction } from './audit';

/**
 * The Owner's staff tools: add people, change roles, deactivate, reset passwords and
 * authenticators. Every function checks the permission itself and re-checks in the database that
 * the viewer is still an active Owner, so a stale viewer object gives nothing.
 *
 * Locking (the same order as mfa.ts, so nothing deadlocks):
 * 1. a transaction-level advisory lock, STAFF_LOCK, taken by every change that can alter who is an
 *    active Owner (all staff changes and the owner command). Two Owners removing each other at the
 *    same moment therefore run one after the other, and the second sees the first's result;
 * 2. the `users` rows of the viewer and the person (`for no key update`, in id order);
 * 3. only then sessions, two_factors and the password hash.
 * Nothing that holds a `users` or `two_factors` row ever waits for STAFF_LOCK, and no library
 * `auth.api` call runs inside these transactions.
 */

type Database = ReturnType<typeof getDb>;

export interface StaffDeps {
  db: Database;
}

const defaultDeps = (): StaffDeps => ({ db: getDb() });

export const ADMIN_ROLES: readonly AdminRole[] = ['owner', 'manager', 'catalog_editor'];
const ADMIN_ROLE_SET: ReadonlySet<string> = new Set(ADMIN_ROLES);
const isAdminRole = (role: unknown): role is AdminRole => typeof role === 'string' && ADMIN_ROLE_SET.has(role);

export type StaffRefusalReason =
  | 'forbidden'
  | 'invalid_name'
  | 'invalid_email'
  | 'invalid_role'
  | 'duplicate_email'
  | 'not_found'
  | 'last_owner'
  | 'invalid_status';

const MESSAGES: Record<StaffRefusalReason, string> = {
  forbidden: 'Only an active Owner can manage staff.',
  invalid_name: 'Enter a name.',
  invalid_email: 'Enter a valid email address.',
  invalid_role: 'Choose Owner, Manager or Catalog Editor.',
  duplicate_email: 'Someone with this email has already been added.',
  not_found: 'This person could not be found.',
  last_owner: 'There must always be at least one active Owner. Make someone else an Owner first.',
  invalid_status: 'Choose whether the person is active or deactivated.',
};

export type StaffRefusal = { ok: false; reason: StaffRefusalReason; message: string };
export type StaffResult<T extends object = object> = ({ ok: true } & T) | StaffRefusal;

export const refuse = (reason: StaffRefusalReason): StaffRefusal => ({ ok: false, reason, message: MESSAGES[reason] });

/** Names are kept as typed, without surrounding spaces. */
const MAX_NAME_LENGTH = 200;
/** One @, something on each side, a dot in the domain, no spaces. Real checking is the person signing in. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Emails are stored and looked up trimmed and in lower case. */
export const normaliseEmail = (email: string) => email.trim().toLowerCase();

export function checkEmail(email: unknown): string | null {
  if (typeof email !== 'string') return null;
  const value = normaliseEmail(email);
  return value.length <= 320 && EMAIL_SHAPE.test(value) ? value : null;
}

export function checkName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const value = name.trim();
  return value.length > 0 && value.length <= MAX_NAME_LENGTH ? value : null;
}

/**
 * A one-time password for the person to change at first sign-in: 20 random letters and digits
 * (about 119 bits, from the platform's secure random source), shown in groups of five. It is
 * returned once and never stored, logged or audited; only its hash is kept.
 */
export function newTemporaryPassword(): string {
  const raw = generateRandomString(20, 'a-z', 'A-Z', '0-9');
  return raw.match(/.{5}/g)!.join('-');
}

/** The library's password hasher (scrypt), the same one sign-in verifies with. */
export const hashTemporaryPassword = (password: string) => hashPassword(password);

/** Serialises every change to who is an active Owner (staff changes and the owner command). */
export async function takeStaffLock(tx: AuditTransaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('argiva.staff'))`);
}

export const countActiveOwners = async (tx: AuditTransaction): Promise<number> =>
  (await tx.select({ n: sql<number>`count(*)::int` }).from(users).where(and(eq(users.role, 'owner'), eq(users.active, true))))[0]!.n;

/** Locks the given people's `users` rows in id order and returns them. */
async function lockPeople(tx: AuditTransaction, ids: string[]) {
  const unique = [...new Set(ids)];
  return tx
    .select({ id: users.id, role: users.role, active: users.active, email: users.email })
    .from(users)
    .where(inArray(users.id, unique))
    .orderBy(asc(users.id))
    .for('no key update');
}

type Person = Awaited<ReturnType<typeof lockPeople>>[number];

/**
 * Runs one staff change: permission check on the viewer object, then one transaction with the
 * staff lock and the viewer's and person's rows locked, the viewer re-checked as an active Owner.
 */
async function asOwner<T extends object>(
  viewer: Viewer,
  targetId: string | null,
  deps: StaffDeps,
  change: (tx: AuditTransaction, people: { actor: Person; target: Person | null }) => Promise<StaffResult<T>>,
): Promise<StaffResult<T>> {
  if (!can(viewer.role, 'staff.manage')) return refuse('forbidden');
  if (!UUID_SHAPE.test(viewer.id)) return refuse('forbidden');
  if (targetId !== null && !UUID_SHAPE.test(targetId)) return refuse('not_found');
  return deps.db.transaction(async (tx) => {
    await takeStaffLock(tx);
    const rows = await lockPeople(tx, targetId ? [viewer.id, targetId] : [viewer.id]);
    const actor = rows.find((row) => row.id === viewer.id);
    // The database, not the viewer object, decides.
    if (!actor || actor.active !== true || !can(actor.role, 'staff.manage')) return refuse('forbidden');
    const target = targetId ? (rows.find((row) => row.id === targetId) ?? null) : null;
    if (targetId && !target) return refuse('not_found');
    return change(tx, { actor, target });
  });
}

const audit = (tx: AuditTransaction, actorId: string, action: AuditAction, targetId: string, details?: Record<string, string | boolean | null>) =>
  recordAudit(tx, { userId: actorId, action, entityType: 'user', entityId: targetId, ...(details ? { details } : {}) });

/** A person on the staff screen: nothing secret, only what the Owner needs to look after them. */
export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  /** Still using a temporary password. */
  mustChangePassword: boolean;
  authenticatorSetUp: boolean;
}

/** Everyone with an admin role, by name. For an active Owner only (re-checked in the database). */
export async function listStaff(viewer: Viewer, deps: StaffDeps = defaultDeps()): Promise<StaffResult<{ people: StaffMember[] }>> {
  if (!can(viewer.role, 'staff.manage') || !UUID_SHAPE.test(viewer.id)) return refuse('forbidden');
  const [actor] = await deps.db.select({ role: users.role, active: users.active }).from(users).where(eq(users.id, viewer.id)).limit(1);
  if (!actor || actor.active !== true || !can(actor.role, 'staff.manage')) return refuse('forbidden');
  const rows = await deps.db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      active: users.active,
      mustChangePassword: users.mustChangePassword,
      authenticatorSetUp: sql<boolean>`exists (select 1 from ${twoFactors} where ${and(
        eq(twoFactors.userId, users.id),
        eq(twoFactors.verified, true),
      )})`,
    })
    .from(users)
    .where(inArray(users.role, [...ADMIN_ROLES]))
    .orderBy(asc(users.name), asc(users.email));
  return { ok: true, people: rows.flatMap((row) => (isAdminRole(row.role) ? [{ ...row, role: row.role }] : [])) };
}

export interface AddStaffInput {
  name: string;
  email: string;
  role: AdminRole;
}

/**
 * Adds a person with a temporary password they must change at first sign-in. Their email is not
 * confirmed until they have signed in and changed it (so Google cannot be linked to a mistyped
 * address before then). The library refuses to create people, so the rows are inserted here.
 */
export async function addStaff(
  viewer: Viewer,
  input: AddStaffInput,
  deps: StaffDeps = defaultDeps(),
): Promise<StaffResult<{ userId: string; temporaryPassword: string }>> {
  if (!can(viewer.role, 'staff.manage')) return refuse('forbidden');
  const name = checkName(input.name);
  if (!name) return refuse('invalid_name');
  const email = checkEmail(input.email);
  if (!email) return refuse('invalid_email');
  if (!isAdminRole(input.role)) return refuse('invalid_role');
  const role = input.role;

  const temporaryPassword = newTemporaryPassword();
  const hash = await hashTemporaryPassword(temporaryPassword);
  return asOwner(viewer, null, deps, async (tx, { actor }) => {
    const created = await insertPerson(tx, { name, email, role, hash });
    if (!created) return refuse('duplicate_email');
    await audit(tx, actor.id, 'staff.added', created, { email, name, role });
    return { ok: true, userId: created, temporaryPassword };
  });
}

/** Inserts the user and their password account; null when the email is taken. */
export async function insertPerson(
  tx: AuditTransaction,
  person: { name: string; email: string; role: AdminRole; hash: string },
): Promise<string | null> {
  const [user] = await tx
    .insert(users)
    .values({
      name: person.name,
      email: person.email,
      role: person.role,
      active: true,
      mustChangePassword: true,
      emailVerified: false,
    })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });
  if (!user) return null;
  await tx.insert(accounts).values({ userId: user.id, providerId: 'credential', accountId: user.id, password: person.hash });
  return user.id;
}

/** Changes a person's role. The last active Owner cannot be demoted, not even by themselves. */
export async function setRole(viewer: Viewer, input: { userId: string; role: AdminRole }, deps: StaffDeps = defaultDeps()): Promise<StaffResult> {
  if (!can(viewer.role, 'staff.manage')) return refuse('forbidden');
  if (!isAdminRole(input.role)) return refuse('invalid_role');
  const role = input.role;
  return asOwner(viewer, input.userId, deps, async (tx, { actor, target }) => {
    if (target!.role === role) return { ok: true };
    if (target!.role === 'owner' && target!.active && (await countActiveOwners(tx)) <= 1) return refuse('last_owner');
    await tx.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, target!.id));
    await audit(tx, actor.id, 'staff.role_changed', target!.id, { from: target!.role, to: role });
    return { ok: true };
  });
}

/**
 * Deactivates (ending every session at once) or reactivates a person. The last active Owner
 * cannot be deactivated. People are never deleted.
 */
export async function setActive(viewer: Viewer, input: { userId: string; active: boolean }, deps: StaffDeps = defaultDeps()): Promise<StaffResult> {
  if (!can(viewer.role, 'staff.manage')) return refuse('forbidden');
  // Only a real boolean: the text "true" from a form must not be read as "deactivate".
  if (typeof input.active !== 'boolean') return refuse('invalid_status');
  const active = input.active;
  return asOwner(viewer, input.userId, deps, async (tx, { actor, target }) => {
    if (target!.active === active) return { ok: true };
    if (!active && target!.role === 'owner' && (await countActiveOwners(tx)) <= 1) return refuse('last_owner');
    await tx.update(users).set({ active, updatedAt: new Date() }).where(eq(users.id, target!.id));
    if (!active) await tx.delete(sessions).where(eq(sessions.userId, target!.id));
    await audit(tx, actor.id, active ? 'staff.reactivated' : 'staff.deactivated', target!.id);
    return { ok: true };
  });
}

/**
 * Gives a person a new temporary password (returned once) that they must change at next sign-in,
 * clears their wrong-password lock and ends their sessions.
 */
export async function resetPassword(
  viewer: Viewer,
  input: { userId: string },
  deps: StaffDeps = defaultDeps(),
): Promise<StaffResult<{ temporaryPassword: string }>> {
  if (!can(viewer.role, 'staff.manage')) return refuse('forbidden');
  const temporaryPassword = newTemporaryPassword();
  const hash = await hashTemporaryPassword(temporaryPassword);
  return asOwner(viewer, input.userId, deps, async (tx, { actor, target }) => {
    await applyPasswordReset(tx, target!.id, hash);
    await audit(tx, actor.id, 'staff.password_reset', target!.id);
    return { ok: true, temporaryPassword };
  });
}

/** The reset itself, on a transaction that already holds the person's `users` row. */
export async function applyPasswordReset(tx: AuditTransaction, userId: string, hash: string): Promise<void> {
  await tx
    .update(users)
    .set({ mustChangePassword: true, failedSignInCount: 0, signInLockedUntil: null, updatedAt: new Date() })
    .where(eq(users.id, userId));
  const updated = await tx
    .update(accounts)
    .set({ password: hash, updatedAt: new Date() })
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, 'credential')))
    .returning({ id: accounts.id });
  if (updated.length === 0) {
    await tx.insert(accounts).values({ userId, providerId: 'credential', accountId: userId, password: hash });
  }
  await tx.delete(sessions).where(eq(sessions.userId, userId));
}

/**
 * Removes a person's authenticator (with its wrong-code count and backup codes), gives them a new
 * temporary password (returned once) and ends their sessions. They set up a new authenticator at
 * next sign-in.
 */
export async function resetAuthenticator(
  viewer: Viewer,
  input: { userId: string },
  deps: StaffDeps = defaultDeps(),
): Promise<StaffResult<{ temporaryPassword: string }>> {
  if (!can(viewer.role, 'staff.manage')) return refuse('forbidden');
  const temporaryPassword = newTemporaryPassword();
  const hash = await hashTemporaryPassword(temporaryPassword);
  return asOwner(viewer, input.userId, deps, async (tx, { actor, target }) => {
    await applyAuthenticatorReset(tx, target!.id, hash);
    await audit(tx, actor.id, 'staff.authenticator_reset', target!.id, { withTemporary: true });
    return { ok: true, temporaryPassword };
  });
}

/**
 * The reset itself, on a transaction that already holds the person's `users` row. The password
 * always goes too: without an authenticator it is the only protection, so whoever knew the old one
 * could set up their own phone.
 */
export async function applyAuthenticatorReset(tx: AuditTransaction, userId: string, hash: string): Promise<void> {
  // Never set to true (Task 6 ruling 1); false here undoes any stray library flag.
  await tx.update(users).set({ twoFactorEnabled: false, updatedAt: new Date() }).where(eq(users.id, userId));
  await tx.delete(twoFactors).where(eq(twoFactors.userId, userId));
  await applyPasswordReset(tx, userId, hash);
}
