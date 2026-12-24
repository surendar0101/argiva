'use client';

import { Button } from '@argiva/ui';
import { startTransition, useState, type FormEvent } from 'react';
import { signOutAction } from '../../app/admin/actions';
import { signOutPlainAction } from '../../app/admin/sign-out-action';
import { noteLeaving, noteSignedOut } from '../../lib/kept-database';
import styles from './admin.module.css';
import { clearPractice, deviceStorage } from './playground/clear-practice';
import { forgetBaseline } from './playground/cleared-baseline';

/** A move to another page is how a server action says it has finished. */
const moved = (error: unknown) => {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT');
};

/**
 * A plain form, so signing out works even before the page is ready; the sign-in page it then leads to
 * clears the device. Once ready, it needs a connection, stops saves at the tap, and removes unsaved
 * changes only when the sign-out has happened.
 */
export function SignOutButton() {
  const [says, setSays] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  function signOut(event: FormEvent) {
    event.preventDefault();
    // Nothing is cleared for a sign-out that cannot happen.
    if (navigator.onLine === false) return setSays('Needs a connection');
    setSays(null);
    clearPractice(deviceStorage());
    // This page did the clearing, so it is not one to be told about.
    forgetBaseline();
    const stayed = noteLeaving();
    setLeaving(true);
    startTransition(async () => {
      try {
        await signOutAction();
      } catch (error) {
        if (!moved(error)) {
          stayed();
          setLeaving(false);
          setSays('Could not sign out. Try again.');
          return;
        }
      }
      noteSignedOut();
    });
  }

  return (
    <form action={signOutPlainAction} onSubmit={signOut}>
      <Button type="submit" variant="outline" disabled={leaving}>
        {leaving ? 'Signing out…' : 'Sign out'}
      </Button>
      {says ? (
        <p className={styles.error} role="alert">
          {says}
        </p>
      ) : null}
    </form>
  );
}
