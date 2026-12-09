// @vitest-environment node
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { config, proxy } from './proxy';

const settings = vi.hoisted(
  (): { baseUrl: string; appEnv: string; storage: { driver: string; localDir?: string; accountId?: string; bucket?: string } } => ({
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

  it.each(['/admin', '/admin/staff', '/admin/sign-in', '/admin/photo-filesx', '/admin/products/photo-files'])('runs for %s', (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
  });

  // Photos check the session themselves, and uploads must not be held in memory by the proxy.
  it.each(['/', '/cart', '/administrator', '/api/auth/ok', '/admin/photo-files/pending/x', '/admin/photo-files'])(
    'does not run for %s',
    (url) => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
    },
  );

  it('does not run for links fetched in advance', () => {
    expect(unstable_doesMiddlewareMatch({ config, url: '/admin', headers: { 'next-router-prefetch': '1' } })).toBe(false);
    expect(unstable_doesMiddlewareMatch({ config, url: '/admin', headers: { purpose: 'prefetch' } })).toBe(false);
  });
});
