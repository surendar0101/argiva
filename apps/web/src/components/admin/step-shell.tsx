import type { ReactNode } from 'react';
import styles from './admin.module.css';
import { SignOutButton } from './sign-out-button';

/** The narrow screens before the admin opens: sign in, new password, authenticator, code. */
export function StepShell({ title, signedIn, children }: { title: string; signedIn: boolean; children: ReactNode }) {
  return (
    <div className={styles.stepShell}>
      <header className={styles.top}>
        <p className={styles.brand}>
          ARGIVA Silvers <span>Admin</span>
        </p>
        {signedIn ? <SignOutButton /> : null}
      </header>
      <main className={styles.step}>
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  );
}
