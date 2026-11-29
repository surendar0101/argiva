import { EnrolForm } from '../../../components/admin/enrol-form';
import { StepShell } from '../../../components/admin/step-shell';
import { requireStep } from '../../../server/admin/open-admin';
import { confirmEnrolmentAction, startEnrolmentAction } from '../actions';

export const metadata = { title: 'Set up your authenticator' };

export default async function EnrolPage() {
  await requireStep('enrol_code');
  return (
    <StepShell title="Set up your authenticator" signedIn>
      <EnrolForm startAction={startEnrolmentAction} confirmAction={confirmEnrolmentAction} />
    </StepShell>
  );
}
