/** How someone is proving who they are. */
export type SignInProvider = 'password' | 'google';

/**
 * The invite rule: only people the Owner added, and who are still active, may sign in.
 * Google must also report the email as verified, so nobody can claim an added email
 * through an unverified Google account.
 */
export function isSignInAllowed(
  user: { active: boolean } | undefined,
  provider: SignInProvider,
  emailVerified: boolean,
): boolean {
  if (!user?.active) return false;
  if (provider === 'google') return emailVerified;
  return true;
}

/** Wrong passwords in a row before password sign-in is locked. Matches the authenticator's lockout. */
export const SIGN_IN_LOCK_THRESHOLD = 10;
/** How long password sign-in stays locked. */
export const SIGN_IN_LOCK_SECONDS = 15 * 60;
/** Signed out after this long without activity. */
export const IDLE_TIMEOUT_SECONDS = 30 * 60;
/** Activity extends the session at most this often, so the idle limit is accurate to within this. */
export const SESSION_REFRESH_SECONDS = 60;
/** Shortest password accepted. */
export const MIN_PASSWORD_LENGTH = 12;
/** Longest password accepted (the library's default limit, set explicitly in auth.ts). */
export const MAX_PASSWORD_LENGTH = 128;
