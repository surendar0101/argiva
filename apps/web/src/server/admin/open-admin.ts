import type { AdminAction } from '@argiva/domain';
import { redirect } from 'next/navigation';
import {
  AdminAccessError,
  getAdminAccess,
  requireAdmin,
  requireAdminSession,
  type AccessOutcome,
  type AdminSession,
  type Viewer,
} from '../auth/guard';

/**
 * How admin pages and server actions use the access guard. Everything is decided on the server,
 * from the database, on every request (one page render shares one read):
 * - a page behind sign-in starts with `openAdminPage(action)`;
 * - a server action behind sign-in starts with `openAdminAction(action)`, or with
 *   `openAdminSessionAction(action)` where the service checks the session again (photo uploads);
 * - a save the screen makes by itself starts with `openAdminSave(action)`, which never redirects;
 * - the change-password, set-up and code steps start with `requireStep(step)`;
 * - the sign-in page starts with `leaveSignIn()`.
 */

const PATHS: Record<AccessOutcome, string> = {
  sign_in: '/admin/sign-in',
  change_password: '/admin/change-password',
  enrol_code: '/admin/enrol',
  enter_code: '/admin/code',
  allow: '/admin',
  // The home page shows the refusal.
  forbidden: '/admin',
};

/** Where a person in this state belongs. */
export const pathFor = (outcome: AccessOutcome): string => PATHS[outcome];

/** Every admin role may do this, so it asks only "is this person fully signed in to the admin?". */
const ANY_ADMIN: AdminAction = 'pricing.view';

const FORBIDDEN_MESSAGE = 'Your role does not allow this.';

export type AdminPage = { allowed: true; viewer: Viewer } | { allowed: false; viewer: Viewer | null };

/**
 * The viewer for a page, or a refusal for a role that may not open it (render `Refused`).
 * Anyone at an earlier step is sent to it.
 */
export async function openAdminPage(action: AdminAction): Promise<AdminPage> {
  try {
    return { allowed: true, viewer: await requireAdmin(action) };
  } catch (error) {
    if (!(error instanceof AdminAccessError)) throw error;
    if (error.outcome !== 'forbidden') redirect(pathFor(error.outcome));
  }
  // Refused: find out who they are, for the menu. A role with no admin access gets none.
  try {
    return { allowed: false, viewer: await requireAdmin(ANY_ADMIN) };
  } catch (error) {
    if (!(error instanceof AdminAccessError)) throw error;
    return { allowed: false, viewer: null };
  }
}

/**
 * The viewer for the frame around signed-in screens. Anyone at an earlier step is sent to it; a
 * role with no admin access gets null. It never stands in for a page's `openAdminPage(action)`.
 */
export async function openAdminFrame(): Promise<Viewer | null> {
  try {
    return await requireAdmin(ANY_ADMIN);
  } catch (error) {
    if (!(error instanceof AdminAccessError)) throw error;
    if (error.outcome !== 'forbidden') redirect(pathFor(error.outcome));
    return null;
  }
}

export type AdminActionGate = { allowed: true; viewer: Viewer } | { allowed: false; message: string };

/** The viewer for a server action, or a message to show. Anyone at an earlier step is sent to it. */
export async function openAdminAction(action: AdminAction): Promise<AdminActionGate> {
  try {
    return { allowed: true, viewer: await requireAdmin(action) };
  } catch (error) {
    return refusedAction(error);
  }
}

export type AdminSaveGate =
  | { allowed: true; viewer: Viewer }
  | { allowed: false; answer: { status: 'signed_out' } | { status: 'refused'; message: string } };

/**
 * For a save made while the person types: a redirect would throw away what is on the screen, so an
 * ended sign-in is answered, and so is one still waiting for its code or a password change: signing
 * in is what mends it. The checks are those of `openAdminAction`.
 */
export async function openAdminSave(action: AdminAction): Promise<AdminSaveGate> {
  try {
    return { allowed: true, viewer: await requireAdmin(action) };
  } catch (error) {
    if (!(error instanceof AdminAccessError)) throw error;
    if (error.outcome !== 'forbidden') return { allowed: false, answer: { status: 'signed_out' } };
    return { allowed: false, answer: { status: 'refused', message: FORBIDDEN_MESSAGE } };
  }
}

export type AdminSessionGate = { allowed: true; session: AdminSession } | { allowed: false; message: string };

/** As `openAdminAction`, with the session exactly as `requireAdminSession` gives it. */
export async function openAdminSessionAction(action: AdminAction): Promise<AdminSessionGate> {
  try {
    return { allowed: true, session: await requireAdminSession(action) };
  } catch (error) {
    return refusedAction(error);
  }
}

function refusedAction(error: unknown): { allowed: false; message: string } {
  if (!(error instanceof AdminAccessError)) throw error;
  if (error.outcome !== 'forbidden') redirect(pathFor(error.outcome));
  return { allowed: false, message: FORBIDDEN_MESSAGE };
}

export type SignInStep = 'change_password' | 'enrol_code' | 'enter_code';

/**
 * For the sign-in steps (pages and actions): returns this request's session token, from the
 * server's own session lookup, if the person is at this step; otherwise sends them where they
 * belong. Never take the token from the browser.
 */
export async function requireStep(step: SignInStep): Promise<string> {
  const { outcome, sessionToken } = await getAdminAccess(ANY_ADMIN);
  if (outcome !== step) redirect(pathFor(outcome));
  if (!sessionToken) redirect(pathFor('sign_in'));
  return sessionToken;
}

/** For the sign-in page: someone already signed in is moved on. */
export async function leaveSignIn(): Promise<void> {
  const { outcome } = await getAdminAccess(ANY_ADMIN);
  if (outcome !== 'sign_in') redirect(pathFor(outcome));
}
