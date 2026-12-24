'use server';

import { redirect } from 'next/navigation';
import { signOutAction } from './actions';

/**
 * Sign out from a page whose script has not loaded: the same sign-out, then the sign-in page is told,
 * so that it can remove what the device still holds. A loaded page removes it itself.
 */
export async function signOutPlainAction(): Promise<void> {
  try {
    await signOutAction();
  } catch (error) {
    // The usual end is a move to the sign-in page, which is replaced below. The cookie has gone by then.
    const digest = (error as { digest?: unknown } | null)?.digest;
    if (typeof digest !== 'string' || !digest.startsWith('NEXT_REDIRECT')) throw error;
  }
  redirect('/admin/sign-in?signedOut=1');
}
