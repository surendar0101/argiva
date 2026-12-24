'use client';

import { Button } from '@argiva/ui';
import { signOutAction } from '../../app/admin/actions';
import { noteSignedOut } from '../../lib/kept-database';
import { clearPractice, deviceStorage } from './playground/clear-practice';
import { forgetBaseline } from './playground/cleared-baseline';

/**
 * A plain form, so signing out works even before the page is ready. Practice and unsaved changes on
 * this device are cleared as it is sent. If the page was not ready, the sign-in page it leads to
 * clears practice; unsaved changes then stay until someone else signs in.
 */
export function SignOutButton() {
  return (
    <form action={signOutAction} onSubmit={() => {
        clearPractice(deviceStorage());
        // This page did the clearing, so it is not one to be told about.
        forgetBaseline();
        noteSignedOut();
      }}>
      <Button type="submit" variant="outline">
        Sign out
      </Button>
    </form>
  );
}
