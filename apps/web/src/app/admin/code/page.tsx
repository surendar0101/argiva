import { CodeForm } from '../../../components/admin/code-form';
import { StepShell } from '../../../components/admin/step-shell';
import { requireStep } from '../../../server/admin/open-admin';
import { verifyCodeAction } from '../actions';

export const metadata = { title: 'Enter your code' };

export default async function CodePage() {
  await requireStep('enter_code');
  return (
    <StepShell title="Enter your code" signedIn>
      <CodeForm action={verifyCodeAction} />
      <p>Lost your phone and your backup codes? Ask the Owner to reset your authenticator.</p>
    </StepShell>
  );
}
