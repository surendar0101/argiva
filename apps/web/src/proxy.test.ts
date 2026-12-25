// @vitest-environment node
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { config, isAdminRequest, proxy } from './proxy';

const settings = vi.hoisted(
  (): { baseUrl: string; appEnv: string; storage: { driver: string; localDir?: string; accountId?: string; bucket?: string }; edgeSecret?: string } => ({
    baseUrl: 'http://localhost:3000',
    appEnv: 'production',
    storage: { driver: 'local', localDir: './.data' },
  }),
);
vi.mock('@argiva/config', () => ({ getConfig: () => settings }));

const VALUE = 'tokentokentoken.c2lnbmF0dXJl%2Bx%2F%3D';
const run = (cookie: string | undefined, method = 'GET', path = '/admin') =>
  proxy(new NextRequest(`${settings.baseUrl}${path}`, { method, headers: cookie ? { cookie } : {} })).headers.getSetCookie();

beforeEach(() => {
  settings.baseUrl = 'http://localhost:3000';
  settings.storage = { driver: 'local', localDir: './.data' };
  delete settings.edgeSecret;
});

const policyOf = (path = '/admin', method = 'GET') =>
  proxy(new NextRequest(`${settings.baseUrl}${path}`, { method })).headers.get('content-security-policy');

describe('the admin content security policy', () => {
  it('lets scripts connect to this site only when photos are kept here', () => {
    expect(policyOf()).toMatch(/connect-src 'self'$/);
    expect(policyOf()).not.toContain('r2.cloudflarestorage.com');
  });

  it('adds the photo storage, and only that, when photos go to R2', () => {
    settings.storage = { driver: 'r2', accountId: 'a'.repeat(32), bucket: 'argiva-photos' };
    expect(policyOf()).toMatch(new RegExp(`connect-src 'self' https://${'a'.repeat(32)}\\.r2\\.cloudflarestorage\\.com$`));
    // Posts (server actions) and every admin path get it too.
    expect(policyOf('/admin/products', 'POST')).toContain('r2.cloudflarestorage.com');
  });

  it('allows the dev server\'s hot reload only on a developer\'s computer', () => {
    expect(policyOf()).not.toContain('ws:');
    settings.appEnv = 'local';
    expect(policyOf()).toMatch(/connect-src 'self' ws: wss:$/);
    settings.appEnv = 'production';
  });

  it('keeps the other rules', () => {
    expect(policyOf()).toContain("frame-ancestors 'none'");
    expect(policyOf()).toContain("form-action 'self'");
  });
});

describe('proxy', () => {
  it('re-issues the session cookie that arrived, unchanged, with a fresh 30 minutes', () => {
    const [cookie, ...others] = run(`better-auth.session_token=${VALUE}`);
    expect(others).toEqual([]);
    expect(cookie).toContain(`better-auth.session_token=${VALUE};`);
    expect(cookie).toMatch(/Max-Age=1800(;|$)/);
    expect(cookie).toMatch(/Path=\/(;|$)/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).not.toMatch(/Secure/i);
  });

  it('uses the secure name and flag on an https site', () => {
    settings.baseUrl = 'https://shop.example.test';
    const [cookie] = run(`__Secure-better-auth.session_token=${VALUE}`);
    expect(cookie).toContain(`__Secure-better-auth.session_token=${VALUE};`);
    expect(cookie).toMatch(/; Secure/i);
    // The unprefixed name is not the session cookie there.
    expect(run(`better-auth.session_token=${VALUE}`)).toEqual([]);
  });

  it('creates nothing when no session cookie arrived', () => {
    expect(run(undefined)).toEqual([]);
    expect(run('other=1; cart=2')).toEqual([]);
    expect(run('better-auth.session_token=')).toEqual([]);
  });

  it('leaves a do-not-remember sign-in alone', () => {
    expect(run(`better-auth.session_token=${VALUE}; better-auth.dont_remember=x.y`)).toEqual([]);
  });

  it('does not touch form posts, so signing out cannot be undone', () => {
    expect(run(`better-auth.session_token=${VALUE}`, 'POST')).toEqual([]);
  });

  const admin = (url: string, headers: Record<string, string> = {}) => isAdminRequest(new NextRequest(`${settings.baseUrl}${url}`, { headers }));

  it.each(['/admin', '/admin/staff', '/admin/sign-in', '/admin/photo-filesx', '/admin/products/photo-files'])('is an admin request: %s', (url) => {
    expect(admin(url)).toBe(true);
  });

  // Photos check the session themselves, and uploads must not be held in memory by the proxy.
  it.each(['/', '/cart', '/administrator', '/api/auth/ok', '/admin/photo-files/pending/x', '/admin/photo-files'])(
    'is not an admin request: %s',
    (url) => {
      expect(admin(url)).toBe(false);
    },
  );

  it('does not treat links fetched in advance as admin requests', () => {
    expect(admin('/admin', { 'next-router-prefetch': '1' })).toBe(false);
    expect(admin('/admin', { purpose: 'prefetch' })).toBe(false);
  });

  it('gives the content security policy and cookie refresh to admin requests only', () => {
    const cart = proxy(new NextRequest(`${settings.baseUrl}/cart`, { headers: { cookie: `better-auth.session_token=${VALUE}` } }));
    expect(cart.headers.get('content-security-policy')).toBeNull();
    expect(cart.headers.getSetCookie()).toEqual([]);
  });
});

describe('the matcher', () => {
  it.each(['/', '/cart', '/_next/static/x.js', '/admin', '/api/health/x', '/api/readyz'])('runs for %s', (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
  });

  it.each(['/api/health', '/api/ready'])('does not run for %s', (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });
});

describe('the edge gate', () => {
  const SECRET = 'edge-secret-for-tests-only-0123456789';
  const send = (path: string, headers: Record<string, string> = {}) => proxy(new NextRequest(`${settings.baseUrl}${path}`, { headers }));

  it('refuses a request without the header, with nothing else said', async () => {
    settings.edgeSecret = SECRET;
    const res = send('/cart');
    expect(res.status).toBe(403);
    expect(await res.text()).toBe('Forbidden');
    expect(res.headers.get('content-type')).toMatch(/^text\/plain/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it('also guards the photo route, which skips only the admin behaviour', () => {
    settings.edgeSecret = SECRET;
    const put = (headers: Record<string, string>) =>
      proxy(new NextRequest(`${settings.baseUrl}/admin/photo-files/pending/x`, { method: 'PUT', headers: { cookie: `better-auth.session_token=${VALUE}`, ...headers } }));
    expect(put({}).status).toBe(403);
    const ok = put({ 'x-argiva-edge': SECRET });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-security-policy')).toBeNull();
    expect(ok.headers.getSetCookie()).toEqual([]);
  });

  it('passes on a request with the header', () => {
    settings.edgeSecret = SECRET;
    const res = send('/cart', { 'x-argiva-edge': SECRET });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it('still refuses an admin request that claims to be a prefetch', () => {
    settings.edgeSecret = SECRET;
    expect(send('/admin', { 'next-router-prefetch': '1' }).status).toBe(403);
    expect(send('/admin', { purpose: 'prefetch' }).status).toBe(403);
  });

  it('keeps the admin behaviour for a request with the header', () => {
    settings.edgeSecret = SECRET;
    const res = send('/admin', { 'x-argiva-edge': SECRET });
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('does not refuse the health route', () => {
    settings.edgeSecret = SECRET;
    expect(send('/api/health').status).toBe(200);
  });

  it('refuses nothing when no secret is set', () => {
    expect(send('/cart').status).toBe(200);
  });
});

describe('the field save address', () => {
  it('is admin: it gets the admin policy, and no cookie of its own', () => {
    expect(isAdminRequest(new NextRequest(`${settings.baseUrl}/api/admin/products/field`, { method: 'POST' }))).toBe(true);
    expect(policyOf('/api/admin/products/field', 'POST')).toContain("frame-ancestors 'none'");
    expect(run(`better-auth.session_token=${VALUE}`, 'POST', '/api/admin/products/field')).toEqual([]);
  });

  it('leaves the other api addresses as they were', () => {
    for (const path of ['/api/auth/sign-in', '/api/administer']) {
      expect(isAdminRequest(new NextRequest(`${settings.baseUrl}${path}`))).toBe(false);
    }
  });
});

describe('the preview frame', () => {
  const band = '/admin/preview/products/0b7e';
  const frame = `${band}/frame`;
  const send = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
    proxy(new NextRequest(`${settings.baseUrl}${path}`, { method, headers }));

  it('may be framed by this site only', () => {
    const policy = send(frame, { 'sec-fetch-dest': 'iframe' }).headers.get('content-security-policy');
    expect(policy).toContain("frame-ancestors 'self';");
    expect(policy).toMatch(/connect-src 'self'$/);
    expect(send(frame).headers.get('x-frame-options')).toBe('SAMEORIGIN');
  });

  it.each([band, `${frame}x`, '/admin', '/admin/preview/look/chandni'])('every other address stays unframeable: %s', (path) => {
    expect(policyOf(path)).toContain("frame-ancestors 'none';");
    // The proxy leaves next.config's DENY in place.
    expect(send(path).headers.get('x-frame-options')).toBeNull();
    expect(send('/ADMIN/preview/products/0b7e/frame').headers.get('x-frame-options')).toBeNull();
  });

  it('keeps its policy when the request claims to be a prefetch', () => {
    expect(send(frame, { purpose: 'prefetch' }).headers.get('content-security-policy')).toContain("frame-ancestors 'self';");
    expect(send(band, { 'next-router-prefetch': '1' }).headers.get('content-security-policy')).toContain("frame-ancestors 'none';");
  });

  it('opened by itself goes to the band page, keeping what was asked for', () => {
    const res = send(`${frame}?waiting=1`, { 'sec-fetch-dest': 'document' });
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(`${settings.baseUrl}${band}?waiting=1`);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  it('is served inside a frame, and the band page is never redirected', () => {
    expect(send(frame, { 'sec-fetch-dest': 'iframe' }).status).toBe(200);
    expect(send(frame).status).toBe(200);
    expect(send(band, { 'sec-fetch-dest': 'document' }).status).toBe(200);
  });

  it('is behind the edge gate like everything else', () => {
    settings.edgeSecret = 'edge-secret-for-tests-only-0123456789';
    expect(send(frame, { 'sec-fetch-dest': 'document' }).status).toBe(403);
  });
});
