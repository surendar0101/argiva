// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changePasswordAction, confirmEnrolmentAction, signOutAction, startEnrolmentAction, verifyCodeAction } from './actions';

const m = vi.hoisted(() => ({
  requireStep: vi.fn(),
  allowAction: vi.fn(),
  verifyCode: vi.fn(),
  verifyBackupCode: vi.fn(),
  startEnrolment: vi.fn(),
  changeOwnPassword: vi.fn(),
  signOut: vi.fn(),
  forwardCookies: vi.fn(),
}));
vi.mock('../../server/admin/open-admin', () => ({ requireStep: m.requireStep }));
vi.mock('../../server/auth/action-limits', () => ({ allowAction: m.allowAction }));
vi.mock('../../server/auth/mfa', () => ({ verifyCode: m.verifyCode, verifyBackupCode: m.verifyBackupCode, startEnrolment: m.startEnrolment }));
vi.mock('../../server/auth/password', () => ({ changeOwnPassword: m.changeOwnPassword }));
vi.mock('../../server/auth/auth', () => ({ getAuth: () => ({ api: { signOut: m.signOut } }) }));
vi.mock('../../server/auth/guard', () => ({ forwardCookies: m.forwardCookies }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers({ cookie: 'c=1' })) }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
/** A browser trying to hand the server a token of its choosing. */
const SMUGGLED = { sessionToken: 'browser-token', token: 'browser-token' };

beforeEach(() => {
  vi.resetAllMocks();
  m.requireStep.mockResolvedValue('server-token');
  m.allowAction.mockResolvedValue(true);
});

describe('every sign-in step checks the server first', () => {
  it.each([
    ['verifyCodeAction', verifyCodeAction, 'enter_code'],
    ['startEnrolmentAction', startEnrolmentAction, 'enrol_code'],
    ['confirmEnrolmentAction', confirmEnrolmentAction, 'enrol_code'],
    ['changePasswordAction', changePasswordAction, 'change_password'],
  ] as const)('%s', async (_name, action, step) => {
    m.requireStep.mockRejectedValue(new Error('REDIRECT /admin/sign-in'));
    await expect(action(form({ code: '123456', password: 'x', saved: 'yes' }))).rejects.toThrow('REDIRECT /admin/sign-in');
    expect(m.requireStep).toHaveBeenCalledWith(step);
    for (const work of [m.allowAction, m.verifyCode, m.verifyBackupCode, m.startEnrolment, m.changeOwnPassword]) {
      expect(work).not.toHaveBeenCalled();
    }
  });
});

describe('verifyCodeAction', () => {
  it('uses the server’s session, never one from the browser, and goes on', async () => {
    m.verifyCode.mockResolvedValue({ ok: true });
    await expect(verifyCodeAction(form({ method: 'authenticator', code: ' 123 456 ', ...SMUGGLED }))).rejects.toThrow('REDIRECT /admin');
    expect(m.allowAction).toHaveBeenCalledWith('code', 'server-token');
    expect(m.verifyCode).toHaveBeenCalledWith('server-token', ' 123 456 ');
    expect(m.verifyBackupCode).not.toHaveBeenCalled();
  });

  it('checks a backup code as one', async () => {
    m.verifyBackupCode.mockResolvedValue({ ok: false, reason: 'invalid_code' });
    expect(await verifyCodeAction(form({ method: 'backup', code: 'abcde-12345' }))).toMatchObject({ status: 'error', field: 'code' });
    expect(m.verifyBackupCode).toHaveBeenCalledWith('server-token', 'abcde-12345');
  });

  it('refuses a burst without checking the code', async () => {
    m.allowAction.mockResolvedValue(false);
    expect(await verifyCodeAction(form({ code: '123456' }))).toEqual({ status: 'error', message: 'Too many tries. Wait a minute, then try again.' });
    expect(m.verifyCode).not.toHaveBeenCalled();
  });

  it('asks for a missing code without counting a try', async () => {
    expect(await verifyCodeAction(form({ code: '  ' }))).toMatchObject({ status: 'error', field: 'code' });
    expect(m.allowAction).not.toHaveBeenCalled();
  });

  it('says when the step is locked', async () => {
    m.verifyCode.mockResolvedValue({ ok: false, reason: 'locked' });
    expect(await verifyCodeAction(form({ code: '123456' }))).toMatchObject({ message: expect.stringContaining('15 minutes') as string });
  });

  it.each([
    ['no_session', '/admin/sign-in'],
    ['change_password', '/admin/change-password'],
    ['not_enrolled', '/admin/enrol'],
  ])('moves on for %s', async (reason, path) => {
    m.verifyCode.mockResolvedValue({ ok: false, reason });
    await expect(verifyCodeAction(form({ code: '123456' }))).rejects.toThrow(`REDIRECT ${path}`);
  });
});

describe('startEnrolmentAction', () => {
  it('returns a locally drawn code, the key and the backup codes, but not the address itself', async () => {
    const totpURI = 'otpauth://totp/ARGIVA:a?secret=ABC';
    m.startEnrolment.mockResolvedValue({ ok: true, totpURI, manualKey: 'ABC', backupCodes: ['a-b'] });
    const state = await startEnrolmentAction(form({ password: 'a long password', ...SMUGGLED }));
    expect(m.allowAction).toHaveBeenCalledWith('enrol', 'server-token');
    expect(m.startEnrolment).toHaveBeenCalledWith('server-token', 'a long password');
    expect(state).toMatchObject({ status: 'started', manualKey: 'ABC', backupCodes: ['a-b'] });
    expect(state.status === 'started' && state.qr.path.startsWith('M')).toBe(true);
    expect(JSON.stringify(state)).not.toContain('otpauth');
  });

  it('refuses a burst without checking the password', async () => {
    m.allowAction.mockResolvedValue(false);
    expect(await startEnrolmentAction(form({ password: 'x' }))).toMatchObject({ status: 'error' });
    expect(m.startEnrolment).not.toHaveBeenCalled();
  });

  it.each([
    ['wrong_password', 'password'],
    ['password_locked', undefined],
  ])('explains %s', async (reason, field) => {
    m.startEnrolment.mockResolvedValue({ ok: false, reason });
    const state = await startEnrolmentAction(form({ password: 'x' }));
    expect(state.status).toBe('error');
    expect(state.status === 'error' && state.field).toBe(field);
  });

  it.each([
    ['no_session', '/admin/sign-in'],
    ['change_password', '/admin/change-password'],
    ['already_enrolled', '/admin/code'],
  ])('moves on for %s', async (reason, path) => {
    m.startEnrolment.mockResolvedValue({ ok: false, reason });
    await expect(startEnrolmentAction(form({ password: 'x' }))).rejects.toThrow(`REDIRECT ${path}`);
  });
});

describe('confirmEnrolmentAction', () => {
  it('needs the backup codes saved first', async () => {
    expect(await confirmEnrolmentAction(form({ code: '123456' }))).toMatchObject({ status: 'error', field: 'saved' });
    expect(m.verifyCode).not.toHaveBeenCalled();
  });

  it('checks only an authenticator code, rate limited with the code step', async () => {
    m.verifyCode.mockResolvedValue({ ok: true });
    await expect(confirmEnrolmentAction(form({ saved: 'yes', code: '123456', method: 'backup', ...SMUGGLED }))).rejects.toThrow('REDIRECT /admin');
    expect(m.allowAction).toHaveBeenCalledWith('code', 'server-token');
    expect(m.verifyCode).toHaveBeenCalledWith('server-token', '123456');
    expect(m.verifyBackupCode).not.toHaveBeenCalled();
  });

  it('refuses a burst', async () => {
    m.allowAction.mockResolvedValue(false);
    expect(await confirmEnrolmentAction(form({ saved: 'yes', code: '123456' }))).toMatchObject({ status: 'error' });
    expect(m.verifyCode).not.toHaveBeenCalled();
  });
});

describe('changePasswordAction', () => {
  const good = { currentPassword: 'temporary', newPassword: 'a long new password', confirmPassword: 'a long new password' };

  it('changes the password of the server’s session and goes on', async () => {
    m.changeOwnPassword.mockResolvedValue({ ok: true });
    await expect(changePasswordAction(form({ ...good, ...SMUGGLED }))).rejects.toThrow('REDIRECT /admin');
    expect(m.allowAction).toHaveBeenCalledWith('password', 'server-token');
    expect(m.changeOwnPassword).toHaveBeenCalledWith('server-token', 'temporary', 'a long new password');
  });

  it.each([
    [{ ...good, currentPassword: '' }, 'currentPassword'],
    [{ ...good, newPassword: '', confirmPassword: '' }, 'newPassword'],
    [{ ...good, confirmPassword: 'different' }, 'confirmPassword'],
  ])('catches a typing mistake without counting a try (%#)', async (fields, field) => {
    expect(await changePasswordAction(form(fields))).toMatchObject({ status: 'error', field });
    expect(m.allowAction).not.toHaveBeenCalled();
    expect(m.changeOwnPassword).not.toHaveBeenCalled();
  });

  it('refuses a burst', async () => {
    m.allowAction.mockResolvedValue(false);
    expect(await changePasswordAction(form(good))).toMatchObject({ status: 'error' });
    expect(m.changeOwnPassword).not.toHaveBeenCalled();
  });

  it.each([
    ['wrong_password', 'currentPassword'],
    ['password_locked', undefined],
    ['too_short', 'newPassword'],
    ['too_long', 'newPassword'],
    ['same_password', 'newPassword'],
  ])('explains %s', async (reason, field) => {
    m.changeOwnPassword.mockResolvedValue({ ok: false, reason });
    const state = await changePasswordAction(form(good));
    expect(state.status).toBe('error');
    expect(state.status === 'error' && state.field).toBe(field);
  });

  it.each([
    ['no_session', '/admin/sign-in'],
    ['code_required', '/admin/code'],
  ])('moves on for %s', async (reason, path) => {
    m.changeOwnPassword.mockResolvedValue({ ok: false, reason });
    await expect(changePasswordAction(form(good))).rejects.toThrow(`REDIRECT ${path}`);
  });
});

describe('signOutAction', () => {
  it('ends the session, clears the cookie and goes to sign-in', async () => {
    const responseHeaders = new Headers({ 'set-cookie': 'a=; Max-Age=0' });
    m.signOut.mockResolvedValue({ headers: responseHeaders });
    await expect(signOutAction()).rejects.toThrow('REDIRECT /admin/sign-in');
    expect(m.signOut).toHaveBeenCalledWith({ headers: expect.any(Headers) as Headers, returnHeaders: true });
    expect(m.forwardCookies).toHaveBeenCalledWith(responseHeaders);
  });
});
