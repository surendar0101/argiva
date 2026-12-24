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

export function contentSecurityPolicy(extraConnect: readonly string[] = [], framedBy: "'none'" | "'self'" = "'none'"): string {
  const connect = ["'self'", ...extraConnect].join(' ');
  return `frame-ancestors ${framedBy}; base-uri 'self'; form-action 'self'; object-src 'none'; connect-src ${connect}`;
}

/** The preview of an unpublished page: the band page and the shop page it holds. */
export const isPreviewPath = (pathname: string): boolean => /^\/admin\/(playground\/)?preview\//.test(pathname);

/**
 * The one address that may be shown inside another page, and only by this site: the shop page inside
 * the preview's band page. Every other address is `frame-ancestors 'none'` and `DENY`.
 */
export const isPreviewFramePath = (pathname: string): boolean => /^\/admin\/(playground\/)?preview\/products\/[^/]+\/frame$/.test(pathname);

/** Never kept by any cache, shared or the browser's own, and never indexed. */
export const previewHeaders: { key: string; value: string }[] = [
  { key: 'Cache-Control', value: 'private, no-store' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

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
    // After the admin's rule, so that these win.
    { source: '/admin/preview/:path*', headers: previewHeaders },
  ];
}
