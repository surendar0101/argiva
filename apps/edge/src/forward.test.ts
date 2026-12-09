import { describe, expect, it, vi } from 'vitest';
import { forwardRequest, type EdgeEnv } from './forward';

const env: EdgeEnv = {
  ORIGIN_URL: 'https://origin.example.run.app',
  PUBLIC_HOST: 'shop.example.test',
  EDGE_SHARED_SECRET: 'the-secret',
};

function fakeSend(response: Response = new Response('ok')) {
  const seen: Request[] = [];
  const send = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    seen.push(new Request(input, init));
    return Promise.resolve(response);
  });
  return { send: send as unknown as typeof fetch, seen, spy: send };
}

describe('forwardRequest', () => {
  it('keeps path, query, method and body', async () => {
    const { send, seen } = fakeSend();
    await forwardRequest(
      new Request('https://shop.example.test/api/x?a=1&b=2', { method: 'POST', body: 'hello' }),
      env,
      send,
    );
    expect(seen[0]!.url).toBe('https://origin.example.run.app/api/x?a=1&b=2');
    expect(seen[0]!.method).toBe('POST');
    expect(await seen[0]!.text()).toBe('hello');
  });

  it('adds the forwarding headers', async () => {
    const { send, seen } = fakeSend();
    await forwardRequest(
      new Request('https://shop.example.test/', { headers: { 'cf-connecting-ip': '9.9.9.9' } }),
      env,
      send,
    );
    const h = seen[0]!.headers;
    expect(h.get('x-forwarded-host')).toBe('shop.example.test');
    expect(h.get('x-forwarded-proto')).toBe('https');
    expect(h.get('x-argiva-edge')).toBe('the-secret');
    expect(h.get('x-forwarded-for')).toBe('9.9.9.9');
  });

  it('replaces incoming forwarded headers instead of appending', async () => {
    const { send, seen } = fakeSend();
    await forwardRequest(
      new Request('https://shop.example.test/', {
        headers: {
          'x-forwarded-for': '1.2.3.4',
          'x-forwarded-host': 'evil.test',
          'x-argiva-edge': 'guess',
          'cf-connecting-ip': '9.9.9.9',
        },
      }),
      env,
      send,
    );
    const h = seen[0]!.headers;
    expect(h.get('x-forwarded-for')).toBe('9.9.9.9');
    expect(h.get('x-forwarded-host')).toBe('shop.example.test');
    expect(h.get('x-argiva-edge')).toBe('the-secret');
  });

  it('drops a spoofed x-forwarded-for when there is no cf-connecting-ip', async () => {
    const { send, seen } = fakeSend();
    await forwardRequest(
      new Request('https://shop.example.test/', { headers: { 'x-forwarded-for': '1.2.3.4' } }),
      env,
      send,
    );
    expect(seen[0]!.headers.has('x-forwarded-for')).toBe(false);
  });

  it('passes cookies in and Set-Cookie, status and Location back without following redirects', async () => {
    const upstream = new Response(null, { status: 302 });
    upstream.headers.set('location', '/next');
    upstream.headers.append('set-cookie', 'a=1; Path=/');
    upstream.headers.append('set-cookie', 'b=2; Path=/');
    const { send, seen, spy } = fakeSend(upstream);
    const res = await forwardRequest(
      new Request('https://shop.example.test/', { headers: { cookie: 'sid=abc' } }),
      env,
      send,
    );
    expect(seen[0]!.headers.get('cookie')).toBe('sid=abc');
    expect((spy.mock.calls[0]![1] as RequestInit).redirect).toBe('manual');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/next');
    expect(res.headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/']);
  });

  it('redirects other hosts to the public host with 308 and does not call the origin', async () => {
    const { send, spy } = fakeSend();
    const res = await forwardRequest(new Request('https://www.shop.example.test/a/b?x=1'), env, send);
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://shop.example.test/a/b?x=1');
    expect(spy).not.toHaveBeenCalled();
  });

  it('answers 502 when the origin cannot be reached', async () => {
    const send = (() => Promise.reject(new Error('boom'))) as unknown as typeof fetch;
    const res = await forwardRequest(new Request('https://shop.example.test/'), env, send);
    expect(res.status).toBe(502);
    expect(await res.text()).toMatch(/unavailable/i);
  });

  it.each(['EDGE_SHARED_SECRET', 'ORIGIN_URL', 'PUBLIC_HOST'] as const)(
    'answers 500 naming %s when it is missing',
    async (name) => {
      const { send, spy } = fakeSend();
      const res = await forwardRequest(
        new Request('https://shop.example.test/'),
        { ...env, [name]: '' },
        send,
      );
      expect(res.status).toBe(500);
      expect(await res.text()).toContain(name);
      expect(spy).not.toHaveBeenCalled();
    },
  );

  it('answers 502 when the origin sends no response headers in time', async () => {
    vi.useFakeTimers();
    try {
      const send = (() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;
      const pending = forwardRequest(new Request('https://shop.example.test/'), env, send);
      await vi.advanceTimersByTimeAsync(60_000);
      const res = await pending;
      expect(res.status).toBe(502);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends the subrequest uncached', async () => {
    const { send, spy } = fakeSend();
    await forwardRequest(new Request('https://shop.example.test/'), env, send);
    expect((spy.mock.calls[0]![1] as RequestInit).cache).toBe('no-store');
  });

  it('redirects plain http on the public host to https in one hop, without calling the origin', async () => {
    const { send, spy } = fakeSend();
    const res = await forwardRequest(new Request('http://shop.example.test/a?x=1'), env, send);
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://shop.example.test/a?x=1');
    expect(spy).not.toHaveBeenCalled();
  });

  it('redirects plain http on another host straight to https on the public host', async () => {
    const { send, spy } = fakeSend();
    const res = await forwardRequest(new Request('http://www.shop.example.test/a?x=1'), env, send);
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://shop.example.test/a?x=1');
    expect(spy).not.toHaveBeenCalled();
  });

  it('answers 500 naming ORIGIN_URL when it is not a valid URL', async () => {
    const { send, spy } = fakeSend();
    const res = await forwardRequest(
      new Request('https://shop.example.test/'),
      { ...env, ORIGIN_URL: 'not a url' },
      send,
    );
    expect(res.status).toBe(500);
    expect(await res.text()).toContain('ORIGIN_URL');
    expect(spy).not.toHaveBeenCalled();
  });

  it('does not pass forwarded or x-real-ip headers from the visitor', async () => {
    const { send, seen } = fakeSend();
    await forwardRequest(
      new Request('https://shop.example.test/', {
        headers: { forwarded: 'for=1.2.3.4', 'x-real-ip': '1.2.3.4' },
      }),
      env,
      send,
    );
    expect(seen[0]!.headers.has('forwarded')).toBe(false);
    expect(seen[0]!.headers.has('x-real-ip')).toBe(false);
  });

  it('matches the public host case-insensitively (no redirect loop)', async () => {
    const { send, spy } = fakeSend();
    const res = await forwardRequest(
      new Request('https://shop.example.test/'),
      { ...env, PUBLIC_HOST: 'Shop.Example.Test' },
      send,
    );
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledOnce();
  });

  it.each(['GET', 'HEAD'])('sends no body for %s', async (method) => {
    const { send, seen } = fakeSend();
    await forwardRequest(new Request('https://shop.example.test/', { method }), env, send);
    expect(seen[0]!.body).toBeNull();
  });

  it('without cf-connecting-ip still sends secret, host and proto but no x-forwarded-for', async () => {
    const { send, seen } = fakeSend();
    await forwardRequest(new Request('https://shop.example.test/'), env, send);
    const h = seen[0]!.headers;
    expect(h.get('x-argiva-edge')).toBe('the-secret');
    expect(h.get('x-forwarded-host')).toBe('shop.example.test');
    expect(h.get('x-forwarded-proto')).toBe('https');
    expect(h.has('x-forwarded-for')).toBe(false);
  });

  it('replaces forwarded headers whatever their capitalisation or repetition', async () => {
    const { send, seen } = fakeSend();
    const headers = new Headers();
    headers.append('X-Forwarded-For', '1.1.1.1');
    headers.append('x-forwarded-for', '2.2.2.2');
    headers.append('X-ARGIVA-EDGE', 'guess1');
    headers.append('x-argiva-edge', 'guess2');
    headers.append('X-Forwarded-Host', 'evil.test');
    headers.append('X-Forwarded-Proto', 'http');
    headers.set('cf-connecting-ip', '9.9.9.9');
    await forwardRequest(new Request('https://shop.example.test/', { headers }), env, send);
    const h = seen[0]!.headers;
    expect(h.get('x-forwarded-for')).toBe('9.9.9.9');
    expect(h.get('x-argiva-edge')).toBe('the-secret');
    expect(h.get('x-forwarded-host')).toBe('shop.example.test');
    expect(h.get('x-forwarded-proto')).toBe('https');
  });
});
