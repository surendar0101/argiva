// Values that exist only for the browser tests. None of them is a real secret: the sign-in secret
// starts "local-only", which the app refuses outside APP_ENV=local, and Google is never called.

export const E2E_AUTH_SECRET = 'local-only-e2e-secret-not-for-real-use-0123';

export const E2E_GOOGLE = {
  clientId: 'e2e-stand-in-client-id',
  clientSecret: 'e2e-stand-in-client-secret',
};

export const FULL_URL = 'http://127.0.0.1:3200';
export const EMPTY_URL = 'http://127.0.0.1:3201';
/** The same full shop with stand-in Google settings, so the Google button is shown. */
export const GOOGLE_URL = 'http://127.0.0.1:3202';
/** Started by server-log.spec.ts itself, which reads what the server writes. */
export const LOGS_URL = 'http://127.0.0.1:3203';
