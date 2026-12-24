import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, headerRules, isPreviewFramePath, otherSecurityHeaders, securityHeaders, uploadOrigin } from './security-headers';

const get = (key: string) => securityHeaders.find((h) => h.key === key)?.value;

describe('securityHeaders', () => {
  it('blocks framing, sniffing and leaky referrers', () => {
    expect(get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(get('Content-Security-Policy')).toContain("object-src 'none'");
    expect(get('X-Frame-Options')).toBe('DENY');
    expect(get('X-Content-Type-Options')).toBe('nosniff');
    expect(get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
  });
  it('enforces HTTPS and denies powerful features', () => {
    expect(get('Strict-Transport-Security')).toMatch(/^max-age=\d{8,}; includeSubDomains$/);
    expect(get('Permissions-Policy')).toBe('camera=(), microphone=(), geolocation=()');
  });

  it('connects to this site only, by default', () => {
    expect(get('Content-Security-Policy')).toMatch(/connect-src 'self'$/);
  });

  it('adds only the photo storage when told, and has an address only for R2', () => {
    const origin = uploadOrigin({ driver: 'r2', accountId: 'b'.repeat(32), bucket: 'x-bucket', accessKeyId: 'k', secretAccessKey: 's' });
    expect(origin).toBe(`https://${'b'.repeat(32)}.r2.cloudflarestorage.com`);
    expect(contentSecurityPolicy([origin!])).toContain(`connect-src 'self' ${origin}`);
    expect(uploadOrigin({ driver: 'local', localDir: './x' })).toBeNull();
  });

  it('leaves the admin policy to the proxy, which adds the storage address at run time', () => {
    const [everywhere, admin, , photos] = headerRules();
    expect(everywhere!.headers).toEqual(securityHeaders);
    expect(admin!.headers).toBe(otherSecurityHeaders);
    expect(admin!.headers.some((h) => h.key === 'Content-Security-Policy')).toBe(false);
    expect(photos!.headers.map((h) => h.key)).toEqual(['Content-Security-Policy']);
    // Only while developing, the hot-reload sockets are allowed.
    expect(headerRules(true)[3]!.headers[0]!.value).toMatch(/connect-src 'self' ws: wss:$/);
    expect(photos!.headers[0]!.value).not.toContain('ws:');
  });
});

describe('the admin addresses under /api', () => {
  it('get the headers of the admin: the policy from the proxy, everything else from here', () => {
    const rules = headerRules();
    expect(rules[0]!.source).toBe('/((?!(?:api/)?admin(?:/|$)).*)');
    expect(rules).toContainEqual({ source: '/api/admin/:path*', headers: otherSecurityHeaders });
  });
});

/** The headers a path ends up with from next.config: every matching rule in turn, the last one winning. */
function headersFor(path: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const rule of headerRules()) {
    const source = rule.source.replace(/:path\*/g, '.*').replace(/:id/g, '[^/]+').replace('/.*', '(?:/.*)?');
    if (new RegExp(`^${source}$`).test(path)) for (const { key, value } of rule.headers) found[key] = value;
  }
  return found;
}

describe('the practice preview addresses', () => {
  it('lets only the inner one be framed, as the real preview does', () => {
    expect(isPreviewFramePath('/admin/playground/preview/products/abc/frame')).toBe(true);
    expect(isPreviewFramePath('/admin/playground/preview/products/abc')).toBe(false);
    expect(isPreviewFramePath('/admin/playground/frame')).toBe(false);
  });
});

describe('the preview addresses', () => {
  const band = '/admin/preview/products/abc';
  const frame = `${band}/frame`;

  it.each([band, frame])('are never kept or indexed: %s', (path) => {
    expect(headersFor(path)['Cache-Control']).toBe('private, no-store');
    expect(headersFor(path)['X-Robots-Tag']).toBe('noindex, nofollow');
  });

  it('know the one inner address; next.config itself never loosens framing (the proxy does, for it alone)', () => {
    expect(headersFor(frame)['X-Frame-Options']).toBe('DENY');
    expect(contentSecurityPolicy([], "'self'")).toContain("frame-ancestors 'self';");
    expect(isPreviewFramePath(frame)).toBe(true);
  });

  it.each([
    '/', '/products/abc', '/admin', '/admin/products/abc', band, `${frame}/more`, `${band}/frames`,
    '/admin/preview/products/a/b/frame', '/admin/preview/look/chandni/frame', '/admin/preview/products//frame',
    '/api/admin/preview/products/abc/frame', '/products/frame',
  ])('keep every other address unframeable: %s', (path) => {
    expect(headersFor(path)['X-Frame-Options']).toBe('DENY');
    expect(isPreviewFramePath(path)).toBe(false);
  });

  it('leave the other admin pages cached as before', () => {
    expect(headersFor('/admin/products')['Cache-Control']).toBeUndefined();
    expect(headersFor('/')['Cache-Control']).toBeUndefined();
  });
});
