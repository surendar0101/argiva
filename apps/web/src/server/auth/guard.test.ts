import type { AdminAction } from '@argiva/domain';
import { APIError } from 'better-auth/api';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openAdminAction, openAdminFrame, openAdminPage, openAdminSave, openAdminSaveAs } from '../admin/open-admin';
import { AdminAccessError, decideAccess, evaluateAccess, requireAdmin, type AccessRead, type AccessState } from './guard';

const next = vi.hoisted(() => ({
  set: vi.fn(),
  getSession: vi.fn(),
  requestHeaders: new Headers({ cookie: 'better-auth.session_token=abc.def' }),
}));
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(next.requestHeaders),
  cookies: () => Promise.resolve({ set: next.set }),
}));
vi.mock('./auth', () => ({ getAuth: () => ({ api: { getSession: next.getSession } }) }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));

/**
 * Vitest runs React's plain build, where `cache` remembers nothing. This stands in for the server
 * build: it remembers while `memo` is set (one page render) and not otherwise (actions, routes).
 */
const render = vi.hoisted(() => ({ memo: null as Map<unknown, unknown> | null }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  cache: <T>(read: () => T) => {
    return (): T => {
      if (!render.memo) return read();
      if (!render.memo.has(read)) render.memo.set(read, read());
      return render.memo.get(read) as T;
    };
  },
}));

/** The one row the guard's own query finds for the session's token. */
const database = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('@argiva/db', async (original) => {
  const query = { from: () => query, innerJoin: () => query, where: () => query, limit: () => Promise.resolve(database.rows) };
  // `exists (...)` in the select list only needs the tables, which stay real.
  return { ...(await original<typeof import('@argiva/db')>()), getDb: () => ({ select: () => query }) };
});

const NOW = new Date('2026-11-27T10:00:00Z');
const LATER = new Date('2026-11-27T10:20:00Z');
const EARLIER = new Date('2026-11-27T09:50:00Z');

type Overrides = {
  session?: Partial<NonNullable<AccessState['session']>> | null;
  user?: Partial<NonNullable<AccessState['user']>> | null;
};

/** A signed-in, active Owner who has passed the code step: everything allowed. */
function state(overrides: Overrides = {}): AccessState {
  return {
    now: NOW,
    session:
      overrides.session === null
        ? null
        : { userId: 'u1', expiresAt: LATER, mfaVerifiedAt: EARLIER, ...overrides.session },
    user:
      overrides.user === null
        ? null
        : {
            id: 'u1',
            role: 'owner',
            active: true,
            mustChangePassword: false,
            authenticatorEnrolled: true,
            ...overrides.user,
          },
  };
}

describe('evaluateAccess', () => {
  it('allows a signed-in, active Owner who passed the code step', () => {
    expect(evaluateAccess(state(), 'staff.manage')).toBe('allow');
  });

  describe('session', () => {
    it('sends people without a session to sign in', () => {
      expect(evaluateAccess(state({ session: null }), 'pricing.view')).toBe('sign_in');
    });
    it('sends people whose user record is missing to sign in', () => {
      expect(evaluateAccess(state({ user: null }), 'pricing.view')).toBe('sign_in');
    });
    it('refuses a session that has run out', () => {
      expect(evaluateAccess(state({ session: { expiresAt: NOW } }), 'pricing.view')).toBe('sign_in');
      expect(evaluateAccess(state({ session: { expiresAt: EARLIER } }), 'pricing.view')).toBe('sign_in');
    });
    it('refuses a session that belongs to someone else', () => {
      expect(evaluateAccess(state({ session: { userId: 'u2' } }), 'pricing.view')).toBe('sign_in');
    });
    it('refuses a session with an unreadable expiry', () => {
      expect(evaluateAccess(state({ session: { expiresAt: new Date(Number.NaN) } }), 'pricing.view')).toBe('sign_in');
    });
  });

  describe('active', () => {
    it('refuses a deactivated person, even with a valid session', () => {
      expect(evaluateAccess(state({ user: { active: false } }), 'pricing.view')).toBe('sign_in');
    });
    it('is checked before the password change', () => {
      expect(evaluateAccess(state({ user: { active: false, mustChangePassword: true } }), 'pricing.view')).toBe('sign_in');
    });
  });

  describe('password change', () => {
    it('requires a new password first', () => {
      expect(evaluateAccess(state({ user: { mustChangePassword: true } }), 'pricing.view')).toBe('change_password');
    });
    it('comes before the code step', () => {
      expect(
        evaluateAccess(state({ user: { mustChangePassword: true }, session: { mfaVerifiedAt: null } }), 'pricing.view'),
      ).toBe('change_password');
    });
  });

  describe('code step', () => {
    for (const role of ['owner', 'manager'] as const) {
      it(`${role}: asks to set up an authenticator when none is set up`, () => {
        expect(
          evaluateAccess(state({ user: { role, authenticatorEnrolled: false }, session: { mfaVerifiedAt: null } }), 'pricing.view'),
        ).toBe('enrol_code');
      });
      it(`${role}: asks for set-up even if an earlier code was accepted on this session`, () => {
        expect(evaluateAccess(state({ user: { role, authenticatorEnrolled: false } }), 'pricing.view')).toBe('enrol_code');
      });
      it(`${role}: asks for the code when this session has not passed it`, () => {
        expect(evaluateAccess(state({ user: { role }, session: { mfaVerifiedAt: null } }), 'pricing.view')).toBe('enter_code');
      });
    }

    it('a Google-created Owner session without mfaVerifiedAt must enter the code', () => {
      // Google sessions skip the library's own challenge; only mfaVerifiedAt counts.
      const google = state({ session: { mfaVerifiedAt: null } });
      expect(evaluateAccess(google, 'pricing.view')).toBe('enter_code');
      expect(evaluateAccess(google, 'staff.manage')).toBe('enter_code');
    });

    it('ignores an unreadable verification time', () => {
      expect(evaluateAccess(state({ session: { mfaVerifiedAt: new Date(Number.NaN) } }), 'pricing.view')).toBe('enter_code');
    });

    it('comes before the permission check', () => {
      expect(evaluateAccess(state({ user: { role: 'manager' }, session: { mfaVerifiedAt: null } }), 'staff.manage')).toBe(
        'enter_code',
      );
    });

    it('a Catalog Editor without an authenticator skips it', () => {
      expect(
        evaluateAccess(
          state({ user: { role: 'catalog_editor', authenticatorEnrolled: false }, session: { mfaVerifiedAt: null } }),
          'pricing.view',
        ),
      ).toBe('allow');
    });

    it('a Catalog Editor who set one up must enter it', () => {
      expect(
        evaluateAccess(state({ user: { role: 'catalog_editor' }, session: { mfaVerifiedAt: null } }), 'pricing.view'),
      ).toBe('enter_code');
      expect(evaluateAccess(state({ user: { role: 'catalog_editor' } }), 'pricing.view')).toBe('allow');
    });
  });

  describe('permission', () => {
    it('uses the role permissions', () => {
      expect(evaluateAccess(state({ user: { role: 'manager' } }), 'pricing.edit')).toBe('allow');
      expect(evaluateAccess(state({ user: { role: 'manager' } }), 'settings.edit')).toBe('forbidden');
      expect(evaluateAccess(state({ user: { role: 'catalog_editor' } }), 'pricing.edit')).toBe('forbidden');
    });

    it('refuses roles with no admin access, and unknown roles', () => {
      for (const role of ['fulfilment', 'support', 'admin', '', 'toString', '__proto__', 'OWNER']) {
        expect(evaluateAccess(state({ user: { role } }), 'pricing.view'), role).toBe('forbidden');
        expect(
          evaluateAccess(state({ user: { role, authenticatorEnrolled: false }, session: { mfaVerifiedAt: null } }), 'pricing.view'),
          role,
        ).toBe('forbidden');
      }
    });

    it('refuses an unknown action', () => {
      expect(evaluateAccess(state(), 'everything' as AdminAction)).toBe('forbidden');
    });
  });
});

describe('AdminAccessError', () => {
  it('carries the outcome', () => {
    const error = new AdminAccessError('enter_code');
    expect(error).toBeInstanceOf(Error);
    expect(error.outcome).toBe('enter_code');
    expect(error.name).toBe('AdminAccessError');
  });
});

describe('requireAdmin', () => {
  beforeEach(() => {
    next.set.mockReset();
    next.getSession.mockReset();
  });

  it('reads the session from the request headers and refuses when there is none', async () => {
    next.getSession.mockResolvedValue({ headers: new Headers(), response: null });
    await expect(requireAdmin('pricing.view')).rejects.toMatchObject({ name: 'AdminAccessError', outcome: 'sign_in' });
    expect(next.getSession).toHaveBeenCalledWith({ headers: next.requestHeaders, returnHeaders: true });
  });

  it('passes the cookie the session read set on to the browser', async () => {
    const responseHeaders = new Headers();
    responseHeaders.append('set-cookie', 'better-auth.session_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax');
    next.getSession.mockResolvedValue({ headers: responseHeaders, response: null });
    await expect(requireAdmin('pricing.view')).rejects.toBeInstanceOf(AdminAccessError);
    expect(next.set).toHaveBeenCalledWith(
      'better-auth.session_token',
      '',
      expect.objectContaining({ maxAge: 0, path: '/', httpOnly: true }),
    );
  });

  it('still decides when Next refuses to set cookies (while a page renders)', async () => {
    next.set.mockImplementation(() => {
      throw new Error('Cookies can only be modified in a Server Action or Route Handler.');
    });
    const responseHeaders = new Headers({ 'set-cookie': 'better-auth.session_token=x; Max-Age=1800; Path=/' });
    next.getSession.mockResolvedValue({ headers: responseHeaders, response: null });
    await expect(requireAdmin('pricing.view')).rejects.toMatchObject({ outcome: 'sign_in' });
  });

  it('does not hide other errors from setting the cookie', async () => {
    next.set.mockImplementation(() => {
      throw new Error('invalid cookie value');
    });
    const responseHeaders = new Headers({ 'set-cookie': 'better-auth.session_token=x; Max-Age=1800; Path=/' });
    next.getSession.mockResolvedValue({ headers: responseHeaders, response: null });
    await expect(requireAdmin('pricing.view')).rejects.toThrow('invalid cookie value');
  });

  it('treats a refused session read as signed out, and fails closed on other errors', async () => {
    next.getSession.mockRejectedValue(new APIError('UNAUTHORIZED'));
    await expect(requireAdmin('pricing.view')).rejects.toMatchObject({ outcome: 'sign_in' });
    next.getSession.mockRejectedValue(new Error('database down'));
    await expect(requireAdmin('pricing.view')).rejects.toThrow('database down');
  });
});

const editorRow = () => ({
  userId: 'u1',
  expiresAt: new Date(Date.now() + 20 * 60_000),
  mfaVerifiedAt: null,
  id: 'u1',
  name: 'Ed',
  email: 'ed@example.test',
  role: 'catalog_editor',
  active: true,
  mustChangePassword: false,
  authenticatorEnrolled: false,
});

describe('decideAccess', () => {
  const read = (): AccessRead => ({
    state: {
      session: { userId: 'u1', expiresAt: new Date(Date.now() + 60_000), mfaVerifiedAt: null },
      user: { id: 'u1', role: 'catalog_editor', active: true, mustChangePassword: false, authenticatorEnrolled: false },
    },
    person: { name: 'Ed', email: 'ed@example.test' },
    sessionToken: 'token',
    responseHeaders: new Headers(),
  });

  it('answers each action for itself from one read', () => {
    const one = read();
    expect(decideAccess(one, 'products.view')).toEqual({
      outcome: 'allow',
      viewer: { id: 'u1', name: 'Ed', email: 'ed@example.test', role: 'catalog_editor' },
      sessionToken: 'token',
    });
    expect(decideAccess(one, 'staff.manage')).toEqual({ outcome: 'forbidden', viewer: null, sessionToken: 'token' });
  });

  it('checks the time when it decides, not when the session was read', () => {
    vi.useFakeTimers();
    try {
      const one = read();
      vi.advanceTimersByTime(60_000);
      expect(decideAccess(one, 'products.view')).toEqual({ outcome: 'sign_in', viewer: null, sessionToken: null });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the session is read once per page render', () => {
  beforeEach(() => {
    render.memo = null;
    next.set.mockReset();
    next.getSession.mockReset();
    next.getSession.mockResolvedValue({ headers: new Headers(), response: { session: { token: 'token' } } });
    database.rows = [editorRow()];
  });
  const newRender = () => (render.memo = new Map());

  it('the frame and the page share one read, and each still decides for itself', async () => {
    newRender();
    await expect(openAdminFrame()).resolves.toMatchObject({ id: 'u1', role: 'catalog_editor' });
    await expect(openAdminPage('staff.manage')).resolves.toMatchObject({ allowed: false, viewer: { id: 'u1' } });
    expect(next.getSession).toHaveBeenCalledTimes(1);
  });

  it('the next request reads again: a person switched off between them is signed out', async () => {
    newRender();
    await expect(requireAdmin('products.view')).resolves.toMatchObject({ id: 'u1' });
    database.rows = [{ ...editorRow(), active: false }];
    newRender();
    await expect(requireAdmin('products.view')).rejects.toMatchObject({ outcome: 'sign_in' });
    expect(next.getSession).toHaveBeenCalledTimes(2);
  });

  it('outside a render (actions and route handlers) every call reads fresh', async () => {
    await expect(requireAdmin('products.view')).resolves.toMatchObject({ id: 'u1' });
    database.rows = [{ ...editorRow(), active: false }];
    await expect(requireAdmin('products.view')).rejects.toMatchObject({ outcome: 'sign_in' });
    expect(next.getSession).toHaveBeenCalledTimes(2);
  });

  it('a read that failed stays a failure for that render, and lets nobody in', async () => {
    next.getSession.mockRejectedValueOnce(new Error('database down'));
    newRender();
    await expect(openAdminFrame()).rejects.toThrow('database down');
    await expect(openAdminPage('products.view')).rejects.toThrow('database down');
    newRender();
    await expect(requireAdmin('products.view')).resolves.toMatchObject({ id: 'u1' });
  });

  it('a refused session read stays signed out for the whole render', async () => {
    next.getSession.mockRejectedValueOnce(new APIError('UNAUTHORIZED'));
    newRender();
    await expect(openAdminFrame()).rejects.toThrow('REDIRECT /admin/sign-in');
    await expect(openAdminPage('products.view')).rejects.toThrow('REDIRECT /admin/sign-in');
    expect(next.getSession).toHaveBeenCalledTimes(1);
  });

  it('every caller still passes the refreshed cookie on', async () => {
    next.getSession.mockResolvedValue({
      headers: new Headers({ 'set-cookie': 'better-auth.session_token=x; Max-Age=1800; Path=/' }),
      response: { session: { token: 'token' } },
    });
    newRender();
    await requireAdmin('products.view');
    await requireAdmin('products.view');
    expect(next.set).toHaveBeenCalledTimes(2);
  });
});

// A server action that finds a cookie set or removed draws the page again, and the page sends a
// signed-out person to sign in, with what they typed.
describe('a save that must keep what was typed', () => {
  const REMOVAL = 'better-auth.session_token=; Max-Age=0; Path=/, better-auth.session_data=; Max-Age=0; Path=/';
  const REFRESH = 'better-auth.session_token=x; Max-Age=1800; Path=/';
  const session = (cookie: string, token: string | null) =>
    next.getSession.mockImplementation(({ returnHeaders }: { returnHeaders?: boolean }) =>
      Promise.resolve(returnHeaders ? { headers: new Headers({ 'set-cookie': cookie }), response: token ? { session: { token } } : null } : null),
    );
  beforeEach(() => {
    render.memo = null;
    next.set.mockReset();
    next.getSession.mockReset();
    database.rows = [editorRow()];
  });

  it('is told it is signed out without the dead cookie being removed', async () => {
    session(REMOVAL, null);
    await expect(openAdminSave('products.edit')).resolves.toEqual({ allowed: false, answer: { status: 'signed_out' } });
    expect(next.set).not.toHaveBeenCalled();
  });

  it('the same for an action whose page says whose it is', async () => {
    session(REMOVAL, null);
    await expect(openAdminSaveAs('stock.edit', 'u1')).resolves.toMatchObject({ allowed: false, refusal: { reason: 'signed_out' } });
    expect(next.set).not.toHaveBeenCalled();
  });

  it.each([
    ['save', () => openAdminSave('products.edit')],
    ['save as', () => openAdminSaveAs('products.edit', 'u1')],
  ])('still passes on the refreshed cookie of a good session (%s)', async (_, open) => {
    session(REFRESH, 'token');
    await expect(open()).resolves.toMatchObject({ allowed: true });
    expect(next.set).toHaveBeenCalledWith('better-auth.session_token', 'x', expect.objectContaining({ maxAge: 1800 }));
  });

  /** An Editor's row as it is at each step short of being let in, and the step's name. */
  const held = [
    ['the code step', { authenticatorEnrolled: true, mfaVerifiedAt: null }],
    ['a password change', { mustChangePassword: true }],
    ['a deactivated person', { active: false }],
    ['the authenticator set-up', { role: 'owner', authenticatorEnrolled: false }],
  ] as const;

  it.each(held)('passes no cookie on at all to someone held at %s', async (_, over) => {
    for (const cookie of [REFRESH, REMOVAL]) {
      database.rows = [{ ...editorRow(), ...over }];
      session(cookie, 'token');
      await expect(openAdminSave('products.edit')).resolves.toMatchObject({ allowed: false, answer: { status: 'signed_out' } });
    }
    expect(next.set).not.toHaveBeenCalled();
  });

  it.each(held)('still passes it on from every other page to someone held at %s', async (_, over) => {
    database.rows = [{ ...editorRow(), ...over }];
    session(REFRESH, 'token');
    await expect(openAdminAction('products.edit')).rejects.toThrow('REDIRECT');
    expect(next.set).toHaveBeenCalledWith('better-auth.session_token', 'x', expect.objectContaining({ maxAge: 1800 }));
  });

  it('passes the refreshed cookie on to someone signed in whose role may not', async () => {
    session(REFRESH, 'token');
    await expect(openAdminSave('staff.manage')).resolves.toMatchObject({ allowed: false, answer: { status: 'refused' } });
    expect(next.set).toHaveBeenCalledWith('better-auth.session_token', 'x', expect.objectContaining({ maxAge: 1800 }));
  });

  it('leaves every other action and page removing a dead cookie', async () => {
    session(REMOVAL, null);
    await expect(openAdminAction('products.edit')).rejects.toThrow('REDIRECT /admin/sign-in');
    expect(next.set).toHaveBeenCalledWith('better-auth.session_token', '', expect.objectContaining({ maxAge: 0 }));
  });
});
