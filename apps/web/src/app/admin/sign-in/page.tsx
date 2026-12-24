import { getConfig } from '@argiva/config';
import { redirect } from 'next/navigation';
import styles from '../../../components/admin/admin.module.css';
import { ClearPracticeOnLoad } from '../../../components/admin/playground/clear-on-sign-in';
import { GoogleButton, SignInForm } from '../../../components/admin/sign-in-form';
import { StepShell } from '../../../components/admin/step-shell';
import { leaveSignIn } from '../../../server/admin/open-admin';

export const metadata = { title: 'Sign in' };

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await leaveSignIn();
  const query = await searchParams;
  // The library adds its reason, which can differ with the account. It is dropped from the address.
  if (query.error !== undefined) redirect('/admin/sign-in?problem=google');
  const google = Boolean(getConfig().auth?.google);

  return (
    <StepShell title="Sign in" signedIn={false}>
      <ClearPracticeOnLoad signedOut={query.signedOut !== undefined} />
      {query.problem === 'google' ? (
        <p className={styles.error} role="alert">
          Google sign-in did not work. Sign in with your email and password, or ask the Owner for help.
        </p>
      ) : null}
      <SignInForm />
      {google ? (
        <>
          <hr className={styles.divider} />
          <GoogleButton />
        </>
      ) : null}
    </StepShell>
  );
}
