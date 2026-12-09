'use client';

import { Button } from '@argiva/ui';
import { signOutAction } from '../../app/admin/actions';
import { clearPractice, deviceStorage } from './playground/clear-practice';
import { forgetBaseline } from './playground/cleared-baseline';

/**
 * A plain form, so signing out works even before the page is ready. Practice on this device is
 * cleared as it is sent; if the page was not ready, the sign-in page it leads to clears it.
 */
export function SignOutButton() {
  return (
    <form action={signOutAction} onSubmit={() => {
        clearPractice(deviceStorage());
        // This page did the clearing, so it is not one to be told about.
        forgetBaseline();
      }}>
      <Button type="submit" variant="outline">
        Sign out
      </Button>
    </form>
  );
}
