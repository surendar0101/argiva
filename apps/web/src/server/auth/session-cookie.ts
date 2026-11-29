import { getCookies } from 'better-auth/cookies';
import { IDLE_TIMEOUT_SECONDS } from './access';

/**
 * The sign-in library's own names and attributes for its cookies on this site (the secure prefix
 * and flag when the address is https). Uses the same two settings that decide them in auth.ts.
 */
export function sessionCookies(baseUrl: string) {
  const { sessionToken, dontRememberToken } = getCookies({ baseURL: baseUrl, session: { expiresIn: IDLE_TIMEOUT_SECONDS } });
  return { sessionToken, dontRememberToken };
}
