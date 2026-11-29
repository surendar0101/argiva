import { Button } from '@argiva/ui';
import { signOutAction } from '../../app/admin/actions';

/** A plain form, so signing out works even before the page is ready. */
export function SignOutButton() {
  return (
    <form action={signOutAction}>
      <Button type="submit" variant="outline">
        Sign out
      </Button>
    </form>
  );
}
