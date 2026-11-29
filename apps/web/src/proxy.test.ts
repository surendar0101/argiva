// @vitest-environment node
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { config, proxy } from './proxy';

const settings = vi.hoisted(() => ({ baseUrl: 'http://localhost:3000' }));
vi.mock('@argiva/config', () => ({ getConfig: () => settings }));

const VALUE = 'tokentokentoken.c2lnbmF0dXJl%2Bx%2F%3D';
const run = (cookie: string | undefined, method = 'GET', path = '/admin') =>
  proxy(new NextRequest(`${settings.baseUrl}${path}`, { method, headers: cookie ? { cookie } : {} })).headers.getSetCookie();

beforeEach(() => {
  settings.baseUrl = 'http://localhost:3000';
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

  it.each(['/admin', '/admin/staff', '/admin/sign-in'])('runs for %s', (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
  });

  it.each(['/', '/cart', '/administrator', '/api/auth/ok'])('does not run for %s', (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });

  it('does not run for links fetched in advance', () => {
    expect(unstable_doesMiddlewareMatch({ config, url: '/admin', headers: { 'next-router-prefetch': '1' } })).toBe(false);
    expect(unstable_doesMiddlewareMatch({ config, url: '/admin', headers: { purpose: 'prefetch' } })).toBe(false);
  });
});
