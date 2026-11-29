'use client';

import { useEffect, useRef } from 'react';
import { AdminForm, CheckboxField, Field } from './admin-form';
import styles from './admin.module.css';
import type { EnrolState, FormState } from './form-state';
import { useAdminAction } from './use-admin-action';

type Started = Extract<EnrolState, { status: 'started' }>;

/** The key in groups of four, which is easier to type. */
const inFours = (key: string) => key.match(/.{1,4}/g)?.join(' ') ?? key;

export function EnrolForm({
  startAction,
  confirmAction,
}: {
  startAction: (data: FormData) => Promise<EnrolState>;
  confirmAction: (data: FormData) => Promise<FormState>;
}) {
  const start = useAdminAction(startAction);

  if (start.state.status === 'started') return <Scan details={start.state} confirmAction={confirmAction} />;

  return (
    <div className={styles.form}>
      <p>
        An authenticator app on your phone gives you a short code each time you sign in. Install one first, then enter
        your password to begin.
      </p>
      <p>
        If a set-up you finished before has stopped working, or you did not start one that appears to be finished, ask
        the Owner to reset your authenticator.
      </p>
      <AdminForm state={start.state} pending={start.pending} onSubmit={start.run} submitLabel="Continue">
        <Field name="password" label="Your password" type="password" autoComplete="current-password" required />
      </AdminForm>
    </div>
  );
}

function Scan({ details, confirmAction }: { details: Started; confirmAction: (data: FormData) => Promise<FormState> }) {
  const confirm = useAdminAction(confirmAction);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <div className={styles.form}>
      <h2 ref={heading} tabIndex={-1}>
        Add ARGIVA to your app
      </h2>
      <p>In your authenticator app, choose to add an account and scan this picture.</p>
      {/* Dark squares on white, whatever the theme, so cameras can read it. */}
      <svg className={styles.qr} viewBox={`0 0 ${details.qr.size} ${details.qr.size}`} role="img" aria-label="QR code to scan with your authenticator app">
        <rect width={details.qr.size} height={details.qr.size} fill="white" />
        <path d={details.qr.path} fill="black" shapeRendering="crispEdges" />
      </svg>
      <p>Cannot scan? Type this setup key into the app instead:</p>
      <p className={styles.secret}>{inFours(details.manualKey)}</p>

      <h2>Save your backup codes</h2>
      <p>
        If you lose your phone, each of these signs you in once. Write them down or print this page and keep them
        somewhere safe. They are shown only now.
      </p>
      <ul className={styles.codes}>
        {details.backupCodes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>

      <h2>Finish</h2>
      <AdminForm state={confirm.state} pending={confirm.pending} onSubmit={confirm.run} submitLabel="Finish set-up">
        <CheckboxField name="saved" label="I have saved my backup codes" />
        <Field name="code" label="6-digit code" hint="The code your app now shows for ARGIVA Silvers." inputMode="numeric" autoComplete="one-time-code" required />
      </AdminForm>
    </div>
  );
}
