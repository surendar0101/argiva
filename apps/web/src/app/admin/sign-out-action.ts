'use server';

import { getConfig } from '@argiva/config';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SIGNED_OUT_COOKIE } from '../../lib/signed-out-cookie';
import { sessionCookies } from '../../server/auth/session-cookie';
import { signOutAction } from './actions';

/**
 * Sign out from a page whose script has not loaded: the same sign-out, then the sign-in page is told,
 * so that it can remove what the device still holds. A loaded page removes it itself.
 */
export async function signOutPlainAction(): Promise<void> {
  try {
    await signOutAction();
  } catch (error) {
    // The usual end is a move to the sign-in page, which is made again below, after the note.
    const digest = (error as { digest?: unknown } | null)?.digest;
    if (typeof digest !== 'string' || !digest.startsWith('NEXT_REDIRECT')) throw error;
  }
  const { secure } = sessionCookies(getConfig().baseUrl).sessionToken.attributes;
  (await cookies()).set(SIGNED_OUT_COOKIE, '1', {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(secure),
    path: '/admin',
    maxAge: 60,
  });
  redirect('/admin/sign-in');
}

/** The sign-in page has acted on the note, so a reload does not act again. A page cannot remove it itself. */
export async function forgetSignOutNoteAction(): Promise<void> {
  (await cookies()).delete({ name: SIGNED_OUT_COOKIE, path: '/admin' });
}
