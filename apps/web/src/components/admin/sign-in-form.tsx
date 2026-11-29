'use client';

import { Button } from '@argiva/ui';
import { useEffect, useRef, useState } from 'react';
import { AdminForm, Field } from './admin-form';
import styles from './admin.module.css';
import { failed, IDLE, type FormState } from './form-state';
import { goTo } from './navigate';
import { useHydrated } from './use-hydrated';

/*
 * Signing in goes to the sign-in library's own addresses, because its per-address rate limit
 * counts only requests made there. Nothing else from the browser calls the library.
 */

const NOT_WORKING = 'Sign-in did not work. Try again shortly.';

function post(path: string, body: Record<string, string>): Promise<Response> {
  return fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function refusalMessage(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === 'string' ? body.code : '';
  if (response.status === 401) return 'That email or password is not right.';
  if (code === 'ACCOUNT_LOCKED') return 'Too many wrong passwords. Try again in 15 minutes, or ask the Owner for a new password.';
  if (response.status === 429) return 'Too many tries. Wait a few seconds, then try again.';
  if (code === 'SIGN_IN_UNAVAILABLE') return 'Sign-in is unavailable right now. Try again shortly.';
  if (code === 'INVALID_EMAIL') return 'Enter a valid email address.';
  return NOT_WORKING;
}

export function SignInForm() {
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, setPending] = useState(false);

  async function signIn(data: FormData) {
    const email = data.get('email');
    const password = data.get('password');
    if (typeof email !== 'string' || !email.trim()) return setState(failed('Enter your email address.', 'email'));
    if (typeof password !== 'string' || !password) return setState(failed('Enter your password.', 'password'));
    setPending(true);
    setState(IDLE);
    try {
      const response = await post('/api/auth/sign-in/email', { email: email.trim(), password });
      // The admin decides the next step (new password, authenticator, or home).
      if (response.ok) return goTo('/admin');
      setState(failed(await refusalMessage(response)));
    } catch {
      setState(failed(NOT_WORKING));
    }
    setPending(false);
  }

  return (
    <AdminForm state={state} pending={pending} onSubmit={(data) => void signIn(data)} submitLabel="Sign in">
      <Field name="email" label="Email" type="email" autoComplete="username" autoCapitalize="none" required />
      <Field name="password" label="Password" type="password" autoComplete="current-password" required />
    </AdminForm>
  );
}

/** Shown only when Google sign-in is set up (decided on the server). */
export function GoogleButton() {
  const hydrated = useHydrated();
  const [error, setError] = useState<{ message: string } | null>(null);
  const [pending, setPending] = useState(false);
  const alert = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);

  async function start() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await post('/api/auth/sign-in/social', {
        provider: 'google',
        callbackURL: '/admin',
        errorCallbackURL: '/admin/sign-in?problem=google',
      });
      const body = (await response.json()) as { url?: unknown };
      if (response.ok && typeof body.url === 'string') return goTo(body.url);
    } catch {
      // Shown below.
    }
    setError({ message: 'Google sign-in did not work. Try again shortly, or use your email and password.' });
    setPending(false);
  }

  return (
    <div className={styles.form}>
      {error ? (
        <p ref={alert} className={styles.error} role="alert" tabIndex={-1}>
          {error.message}
        </p>
      ) : null}
      <Button variant="outline" disabled={!hydrated} aria-disabled={pending || undefined} onClick={() => void start()}>
        Sign in with Google
      </Button>
    </div>
  );
}
