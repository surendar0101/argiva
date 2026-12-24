import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAccessError } from '../auth/guard';
import { leaveSignIn, openAdminAction, openAdminFrame, openAdminPage, openAdminSave, openAdminSessionAction, pathFor, requireStep } from './open-admin';

const guard = vi.hoisted(() => ({ requireAdmin: vi.fn(), requireAdminSession: vi.fn(), getAdminAccess: vi.fn() }));
vi.mock('../auth/guard', async (original) => ({ ...(await original<typeof import('../auth/guard')>()), ...guard }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));

const viewer = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'manager' as const };

beforeEach(() => vi.resetAllMocks());

describe('pathFor', () => {
  it.each([
    ['sign_in', '/admin/sign-in'],
    ['change_password', '/admin/change-password'],
    ['enrol_code', '/admin/enrol'],
    ['enter_code', '/admin/code'],
    ['allow', '/admin'],
    ['forbidden', '/admin'],
  ] as const)('sends %s to %s', (outcome, path) => {
    expect(pathFor(outcome)).toBe(path);
  });
});

describe('openAdminPage', () => {
  it('asks for the page’s own permission and returns the viewer', async () => {
    guard.requireAdmin.mockResolvedValue(viewer);
    await expect(openAdminPage('staff.manage')).resolves.toEqual({ allowed: true, viewer });
    expect(guard.requireAdmin).toHaveBeenCalledWith('staff.manage');
  });

  it.each(['sign_in', 'change_password', 'enrol_code', 'enter_code'] as const)('moves a %s visitor to the right step', async (outcome) => {
    guard.requireAdmin.mockRejectedValue(new AdminAccessError(outcome));
    await expect(openAdminPage('pricing.view')).rejects.toThrow(`REDIRECT ${pathFor(outcome)}`);
  });

  it('refuses a forbidden role, keeping their name for the menu', async () => {
    guard.requireAdmin.mockRejectedValueOnce(new AdminAccessError('forbidden')).mockResolvedValueOnce(viewer);
    await expect(openAdminPage('staff.manage')).resolves.toEqual({ allowed: false, viewer });
    expect(guard.requireAdmin).toHaveBeenLastCalledWith('pricing.view');
  });

  it('refuses a role with no admin access at all, without a viewer and without a loop', async () => {
    guard.requireAdmin.mockRejectedValue(new AdminAccessError('forbidden'));
    await expect(openAdminPage('pricing.view')).resolves.toEqual({ allowed: false, viewer: null });
  });

  it('does not hide other errors', async () => {
    guard.requireAdmin.mockRejectedValue(new Error('database down'));
    await expect(openAdminPage('pricing.view')).rejects.toThrow('database down');
  });
});

describe('openAdminFrame', () => {
  it('returns the viewer of anyone fully signed in to the admin', async () => {
    guard.requireAdmin.mockResolvedValue(viewer);
    await expect(openAdminFrame()).resolves.toEqual(viewer);
    expect(guard.requireAdmin).toHaveBeenCalledWith('pricing.view');
  });

  it.each(['sign_in', 'change_password', 'enrol_code', 'enter_code'] as const)('moves a %s visitor to the right step', async (outcome) => {
    guard.requireAdmin.mockRejectedValue(new AdminAccessError(outcome));
    await expect(openAdminFrame()).rejects.toThrow(`REDIRECT ${pathFor(outcome)}`);
  });

  it('gives nothing to a role with no admin access, without a redirect', async () => {
    guard.requireAdmin.mockRejectedValue(new AdminAccessError('forbidden'));
    await expect(openAdminFrame()).resolves.toBeNull();
  });

  it('does not hide other errors', async () => {
    guard.requireAdmin.mockRejectedValue(new Error('database down'));
    await expect(openAdminFrame()).rejects.toThrow('database down');
  });
});

describe('openAdminAction', () => {
  it('returns the viewer when allowed', async () => {
    guard.requireAdmin.mockResolvedValue(viewer);
    await expect(openAdminAction('pricing.edit')).resolves.toEqual({ allowed: true, viewer });
    expect(guard.requireAdmin).toHaveBeenCalledWith('pricing.edit');
  });

  it('returns a plain refusal for a forbidden role', async () => {
    guard.requireAdmin.mockRejectedValue(new AdminAccessError('forbidden'));
    await expect(openAdminAction('staff.manage')).resolves.toEqual({ allowed: false, message: 'Your role does not allow this.' });
  });

  it.each([
    ['sign_in', '/admin/sign-in'],
    ['enter_code', '/admin/code'],
    ['enrol_code', '/admin/enrol'],
    ['change_password', '/admin/change-password'],
  ] as const)('sends a %s visitor to %s and gives no viewer', async (outcome, path) => {
    guard.requireAdmin.mockRejectedValue(new AdminAccessError(outcome));
    await expect(openAdminAction('staff.manage')).rejects.toThrow(`REDIRECT ${path}`);
  });
});

describe('openAdminSessionAction', () => {
  it('hands on exactly the session the guard gives', async () => {
    const session = { viewer, sessionToken: 'server-token' };
    guard.requireAdminSession.mockResolvedValue(session);
    const gate = await openAdminSessionAction('products.edit');
    expect(guard.requireAdminSession).toHaveBeenCalledWith('products.edit');
    expect(gate.allowed && gate.session).toBe(session);
  });

  it('refuses a forbidden role and sends others to their step', async () => {
    guard.requireAdminSession.mockRejectedValueOnce(new AdminAccessError('forbidden'));
    await expect(openAdminSessionAction('products.edit')).resolves.toEqual({ allowed: false, message: 'Your role does not allow this.' });
    guard.requireAdminSession.mockRejectedValueOnce(new AdminAccessError('enter_code'));
    await expect(openAdminSessionAction('products.edit')).rejects.toThrow('REDIRECT /admin/code');
  });
});

describe('requireStep', () => {
  it('gives the server’s own session token to the person at that step', async () => {
    guard.getAdminAccess.mockResolvedValue({ outcome: 'enter_code', viewer: null, sessionToken: 'server-token' });
    await expect(requireStep('enter_code')).resolves.toBe('server-token');
  });

  it.each([
    ['sign_in', '/admin/sign-in'],
    ['change_password', '/admin/change-password'],
    ['enrol_code', '/admin/enrol'],
    ['allow', '/admin'],
    ['forbidden', '/admin'],
  ] as const)('sends a %s visitor of the code step to %s', async (outcome, path) => {
    guard.getAdminAccess.mockResolvedValue({ outcome, viewer: null, sessionToken: outcome === 'sign_in' ? null : 't' });
    await expect(requireStep('enter_code')).rejects.toThrow(`REDIRECT ${path}`);
  });

  it('treats a missing token as signed out', async () => {
    guard.getAdminAccess.mockResolvedValue({ outcome: 'enter_code', viewer: null, sessionToken: null });
    await expect(requireStep('enter_code')).rejects.toThrow('REDIRECT /admin/sign-in');
  });
});

describe('leaveSignIn', () => {
  it('stays for a signed-out visitor', async () => {
    guard.getAdminAccess.mockResolvedValue({ outcome: 'sign_in', viewer: null, sessionToken: null });
    await expect(leaveSignIn()).resolves.toBeUndefined();
  });

  it('moves a signed-in person on', async () => {
    guard.getAdminAccess.mockResolvedValue({ outcome: 'enter_code', viewer: null, sessionToken: 't' });
    await expect(leaveSignIn()).rejects.toThrow('REDIRECT /admin/code');
  });
});

describe('openAdminSave', () => {
  it('asks for the save’s own permission and returns the viewer', async () => {
    guard.requireAdmin.mockResolvedValue(viewer);
    await expect(openAdminSave('products.edit')).resolves.toEqual({ allowed: true, viewer });
    expect(guard.requireAdmin).toHaveBeenCalledWith('products.edit', { cookieOnlyWhenSignedIn: true });
  });

  it('answers that the sign-in ended, without a redirect', async () => {
    guard.requireAdmin.mockRejectedValue(new AdminAccessError('sign_in'));
    await expect(openAdminSave('products.edit')).resolves.toEqual({ allowed: false, answer: { status: 'signed_out' } });
  });

  it.each(['change_password', 'enrol_code', 'enter_code'] as const)('answers signed out to a %s visitor, who must finish signing in', async (outcome) => {
    guard.requireAdmin.mockRejectedValue(new AdminAccessError(outcome));
    await expect(openAdminSave('products.edit')).resolves.toEqual({ allowed: false, answer: { status: 'signed_out' } });
  });

  it('refuses a role that may not, without a redirect', async () => {
    guard.requireAdmin.mockRejectedValue(new AdminAccessError('forbidden'));
    await expect(openAdminSave('products.edit')).resolves.toEqual({
      allowed: false,
      answer: { status: 'refused', message: 'Your role does not allow this.' },
    });
  });

  it('does not hide other errors', async () => {
    guard.requireAdmin.mockRejectedValue(new Error('database down'));
    await expect(openAdminSave('products.edit')).rejects.toThrow('database down');
  });
});
