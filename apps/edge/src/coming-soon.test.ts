import { describe, expect, it, vi } from 'vitest';
import { handleRequest, type SiteEnv } from './coming-soon';

// No origin and no secret: the closed page must work without either.
const closed: SiteEnv = {
  SITE_MODE: 'closed',
  PUBLIC_HOST: 'shop.example.test',
  INSTAGRAM_URL: 'https://social.example.test/brand/',
  SUPPORT_EMAIL: 'help@example.test',
};
const open: SiteEnv = {
  ...closed,
  SITE_MODE: 'open',
  ORIGIN_URL: 'https://origin.example.run.app',
  EDGE_SHARED_SECRET: 'the-secret',
};

function call(path: string, env: SiteEnv, init?: RequestInit, host = 'https://shop.example.test') {
  const send = vi.fn(() => Promise.resolve(new Response('the shop')));
  const answer = handleRequest(new Request(`${host}${path}`, init), env, send);
  return { send, answer };
}

describe('site mode', () => {
  it('forwards to the shop only when the mode is exactly open', async () => {
    const { send, answer } = call('/', open);
    expect(await (await answer).text()).toBe('the shop');
    expect(send).toHaveBeenCalledOnce();
  });

  it.each([undefined, '', 'closed', 'Open', 'OPEN', ' open', 'true'])(
    'stays closed for mode %j, even with a working origin',
    async (mode) => {
      const { send, answer } = call('/', { ...open, SITE_MODE: mode });
      expect(await (await answer).text()).toContain('Coming soon');
      expect(send).not.toHaveBeenCalled();
    },
  );
});

describe('when closed', () => {
  it('shows the brand, the links and nothing that runs or loads from elsewhere', async () => {
    const res = await call('/', closed).answer;
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    for (const text of [
      'ARGIVA Silvers',
      'Modern Silver. Timeless Stories.',
      'A family legacy, carried forward with a modern touch.',
      'Coming soon',
      'href="https://social.example.test/brand/"',
      'href="mailto:help@example.test"',
      '<html lang="en">',
      'name="viewport"',
    ]) {
      expect(html).toContain(text);
    }
    expect(html).not.toMatch(/<script|<link|<img|@import|url\(/i);
  });

  it('sends protective headers', async () => {
    const { headers } = await call('/', closed).answer;
    expect(headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('x-frame-options')).toBe('DENY');
    expect(headers.get('strict-transport-security')).toContain('max-age=');
    // Opening the shop must not be held back by a stored copy of this page.
    expect(headers.get('cache-control')).toBe('no-store');
  });

  it.each(['/admin', '/admin/sign-in', '/products/x?a=1', '/api/health', '/_next/static/x.js', '//evil.test'])(
    'sends %s to the page without contacting the shop',
    async (path) => {
      const { send, answer } = call(path, { ...open, SITE_MODE: 'closed' });
      const res = await answer;
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('https://shop.example.test/');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('refuses anything but reading', async () => {
    const res = await call('/', closed, { method: 'POST', body: 'x' }).answer;
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET, HEAD');
  });

  it('answers HEAD without a body', async () => {
    const res = await call('/', closed, { method: 'HEAD' }).answer;
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
  });

  it('lets search engines in', async () => {
    const res = await call('/robots.txt', closed).answer;
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('User-agent: *\nAllow: /\n');
  });

  it.each(['https://www.shop.example.test', 'http://shop.example.test'])('sends %s to the public address', async (host) => {
    const res = await call('/', closed, undefined, host).answer;
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://shop.example.test/');
  });

  it('leaves out a link that is not configured, and escapes the others', async () => {
    const html = await (
      await call('/', { SITE_MODE: 'closed', PUBLIC_HOST: 'shop.example.test', INSTAGRAM_URL: 'https://a.test/"><b>' }).answer
    ).text();
    expect(html).not.toContain('mailto:');
    expect(html).not.toContain('<b>');
  });

  it('says so when the public host is missing', async () => {
    const res = await call('/', { SITE_MODE: 'closed' }).answer;
    expect(res.status).toBe(500);
    expect(await res.text()).toContain('PUBLIC_HOST');
  });
});
