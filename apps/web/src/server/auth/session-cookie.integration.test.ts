// The proxy's cookie against the library's own, from a real sign-in.
import { accounts, closeDb, getDb, rateLimits, users } from '@argiva/db';
import { hashPassword } from 'better-auth/crypto';
import { NextRequest } from 'next/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { proxy } from '../../proxy';
import { createAuth } from './auth';

const settings = vi.hoisted(() => ({ baseUrl: 'http://localhost:3000' }));
vi.mock('@argiva/config', async (original) => {
  const real = await original<typeof import('@argiva/config')>();
  // The real settings (including the test database), with the site address swapped per test.
  return { ...real, getConfig: () => ({ ...real.getConfig(), ...settings }) };
});

const db = getDb();
const PASSWORD = 'correct horse battery';

afterAll(async () => {
  await closeDb();
});
beforeEach(async () => {
  await db.delete(rateLimits);
});

/** Name and attributes, ignoring order and the capital letters of attribute names. */
function shape(setCookie: string) {
  const [pair, ...attributes] = setCookie.split(';').map((part) => part.trim());
  return { pair: pair!, attributes: attributes.map((a) => a.toLowerCase()).filter((a) => !a.startsWith('expires=')).sort() };
}

describe.each(['http://localhost:3000', 'https://shop.example.test'])('the proxy’s session cookie on %s', (baseUrl) => {
  it('is exactly the one the library sets', async () => {
    settings.baseUrl = baseUrl;
    const [user] = await db
      .insert(users)
      .values({ email: `cookie-${Date.now()}-${baseUrl.length}@example.test`, name: 'Cookie', role: 'owner' })
      .returning();
    await db.insert(accounts).values({ userId: user!.id, providerId: 'credential', accountId: user!.id, password: await hashPassword(PASSWORD) });
    const auth = createAuth({ db, baseUrl, auth: { secret: 'local-only-integration-secret-not-for-real-use' }, logLevel: 'error' });
    const response = await auth.handler(
      new Request(`${baseUrl}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { origin: baseUrl, 'content-type': 'application/json', 'x-forwarded-for': '10.99.0.1' },
        body: JSON.stringify({ email: user!.email, password: PASSWORD }),
      }),
    );
    expect(response.status).toBe(200);
    const library = response.headers.getSetCookie().find((c) => c.includes('session_token='))!;
    const sent = library.split(';')[0]!;

    const reissued = proxy(new NextRequest(`${baseUrl}/admin`, { headers: { cookie: sent } })).headers.getSetCookie();

    expect(reissued).toHaveLength(1);
    expect(shape(reissued[0]!)).toEqual(shape(library));
  });
});
