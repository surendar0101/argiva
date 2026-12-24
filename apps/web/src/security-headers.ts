/**
 * The site's security headers. The Content-Security-Policy says where scripts may connect: this site,
 * and, only on the admin, the photo storage that photos are uploaded to (decided at run time from
 * the settings, by the proxy), so a script that should not be there cannot send anything elsewhere.
 * Google sign-in is a redirect, not a request from a script, and needs nothing here.
 */
import type { StorageConfig } from '@argiva/config';

/** Where the next dev server's hot reload connects. Only while developing (APP_ENV=local). */
export const DEV_SOCKETS = ['ws:', 'wss:'];

/** The storage address a browser uploads photos to, or null when photos go through this site. */
export function uploadOrigin(storage: StorageConfig): string | null {
  return storage.driver === 'r2' ? `https://${storage.accountId}.r2.cloudflarestorage.com` : null; // allow-hardcoded: R2's fixed S3 host
}

export function contentSecurityPolicy(extraConnect: readonly string[] = []): string {
  const connect = ["'self'", ...extraConnect].join(' ');
  return `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; connect-src ${connect}`;
}

/** Everything but the policy, which the admin gets from the proxy. */
export const otherSecurityHeaders: { key: string; value: string }[] = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const policyHeader = (extraConnect: readonly string[]) => ({ key: 'Content-Security-Policy', value: contentSecurityPolicy(extraConnect) });

/** The whole set, with the plain policy. */
export const securityHeaders: { key: string; value: string }[] = [policyHeader([]), ...otherSecurityHeaders];

/**
 * For next.config: the whole set everywhere but the admin; there, everything but the policy, which
 * the proxy sets with the storage address. The photo route (not run by the proxy) has the plain
 * policy. `developing` also allows the dev server's hot-reload sockets.
 */
export function headerRules(developing = false) {
  const policy = policyHeader(developing ? DEV_SOCKETS : []);
  return [
    { source: '/((?!(?:api/)?admin(?:/|$)).*)', headers: [policy, ...otherSecurityHeaders] },
    { source: '/admin/:path*', headers: otherSecurityHeaders },
    { source: '/api/admin/:path*', headers: otherSecurityHeaders },
    { source: '/admin/photo-files/:path*', headers: [policy] },
  ];
}
