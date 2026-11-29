'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { failed, type EnrolState, type FormState } from '../../components/admin/form-state';
import { requireStep } from '../../server/admin/open-admin';
import { drawQr } from '../../server/admin/qr';
import { allowAction } from '../../server/auth/action-limits';
import { getAuth } from '../../server/auth/auth';
import { forwardCookies } from '../../server/auth/guard';
import { startEnrolment, verifyBackupCode, verifyCode, type CodeResult } from '../../server/auth/mfa';
import { changeOwnPassword } from '../../server/auth/password';

/*
 * The sign-in steps. Each action starts with `requireStep`, which gives the session token from
 * the server's own lookup; nothing about who is asking comes from the form.
 */

const TOO_MANY = 'Too many tries. Wait a minute, then try again.';
const PASSWORD_LOCKED = 'Too many wrong passwords. Wait 15 minutes, or ask the Owner to reset your password.';
const CODE_LOCKED = 'Too many wrong codes. Wait 15 minutes, or ask the Owner to reset your authenticator.';

const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};

/** Where the person belongs, or the message, after a refused code. */
function codeRefusal(reason: Extract<CodeResult, { ok: false }>['reason'], wrong: string): FormState {
  switch (reason) {
    case 'no_session':
      return redirect('/admin/sign-in');
    case 'change_password':
      return redirect('/admin/change-password');
    case 'not_enrolled':
      return redirect('/admin/enrol');
    case 'locked':
      return failed(CODE_LOCKED);
    case 'invalid_code':
      return failed(wrong, 'code');
  }
}

export async function verifyCodeAction(data: FormData): Promise<FormState> {
  const token = await requireStep('enter_code');
  const backup = text(data, 'method') === 'backup';
  const code = text(data, 'code');
  if (!code.trim()) return failed(backup ? 'Enter a backup code.' : 'Enter the 6-digit code.', 'code');
  if (!(await allowAction('code', token))) return failed(TOO_MANY);
  const result = await (backup ? verifyBackupCode(token, code) : verifyCode(token, code));
  if (result.ok) redirect('/admin');
  return codeRefusal(
    result.reason,
    backup ? 'That backup code is not right, or it has been used.' : 'That code is not right. Check your app and try again.',
  );
}

export async function startEnrolmentAction(data: FormData): Promise<EnrolState> {
  const token = await requireStep('enrol_code');
  const password = text(data, 'password');
  if (!password) return failed('Enter your password.', 'password');
  if (!(await allowAction('enrol', token))) return failed(TOO_MANY);
  const result = await startEnrolment(token, password);
  if (result.ok) {
    // The address holds the secret: only the picture drawn from it and the key go to the screen.
    return { status: 'started', qr: drawQr(result.totpURI), manualKey: result.manualKey, backupCodes: result.backupCodes };
  }
  switch (result.reason) {
    case 'no_session':
      return redirect('/admin/sign-in');
    case 'change_password':
      return redirect('/admin/change-password');
    case 'already_enrolled':
      return redirect('/admin/code');
    case 'password_locked':
      return failed(PASSWORD_LOCKED);
    case 'wrong_password':
      return failed('That password is not right.', 'password');
  }
}

/** The first code from the app finishes the set-up. Backup codes cannot. */
export async function confirmEnrolmentAction(data: FormData): Promise<FormState> {
  const token = await requireStep('enrol_code');
  if (text(data, 'saved') !== 'yes') return failed('Save your backup codes, then tick the box.', 'saved');
  const code = text(data, 'code');
  if (!code.trim()) return failed('Enter the 6-digit code.', 'code');
  if (!(await allowAction('code', token))) return failed(TOO_MANY);
  const result = await verifyCode(token, code);
  if (result.ok) redirect('/admin');
  // Reset while this screen was open: reloading starts the set-up again.
  if (result.reason === 'not_enrolled') return failed('Set-up has to start again. Reload this page.');
  return codeRefusal(result.reason, 'That code is not right. Check your app and try again.');
}

export async function changePasswordAction(data: FormData): Promise<FormState> {
  const token = await requireStep('change_password');
  const current = text(data, 'currentPassword');
  const next = text(data, 'newPassword');
  if (!current) return failed('Enter your temporary password.', 'currentPassword');
  if (!next) return failed('Enter a new password.', 'newPassword');
  if (text(data, 'confirmPassword') !== next) return failed('The two new passwords are not the same.', 'confirmPassword');
  if (!(await allowAction('password', token))) return failed(TOO_MANY);
  const result = await changeOwnPassword(token, current, next);
  if (result.ok) redirect('/admin');
  switch (result.reason) {
    case 'no_session':
      return redirect('/admin/sign-in');
    case 'code_required':
      return redirect('/admin/code');
    case 'password_locked':
      return failed(PASSWORD_LOCKED);
    case 'wrong_password':
      return failed('That temporary password is not right.', 'currentPassword');
    case 'too_short':
      return failed('Use at least 12 characters.', 'newPassword');
    case 'too_long':
      return failed('Use no more than 128 characters.', 'newPassword');
    case 'same_password':
      return failed('Choose a password different from the temporary one.', 'newPassword');
  }
}

/**
 * Ends this browser's sign-in. Open to anyone at any step: the library acts only on the signed
 * cookie that arrives, so a person can end nothing but their own session.
 */
export async function signOutAction(): Promise<void> {
  const result = await getAuth().api.signOut({ headers: await headers(), returnHeaders: true });
  await forwardCookies(result.headers);
  redirect('/admin/sign-in');
}
