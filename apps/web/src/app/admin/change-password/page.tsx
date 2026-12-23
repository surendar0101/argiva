import { ChangePasswordForm } from '../../../components/admin/change-password-form';
import { StepShell } from '../../../components/admin/step-shell';
import { requireStep } from '../../../server/admin/open-admin';
import { changePasswordAction } from '../actions';

export const metadata = { title: 'Choose a new password' };

export default async function ChangePasswordPage() {
  await requireStep('change_password');
  return (
    <StepShell title="Choose a new password" signedIn>
      <p>You signed in with a temporary password. Choose your own before you go on. Pick one you have never used here.</p>
      <ChangePasswordForm action={changePasswordAction} />
    </StepShell>
  );
}
