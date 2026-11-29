import type { AdminAction } from '@argiva/domain';
import { APIError } from 'better-auth/api';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAccessError, evaluateAccess, requireAdmin, type AccessState } from './guard';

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
