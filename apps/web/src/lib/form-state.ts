/** What an admin server action sends back to its form. A redirect sends nothing back. */
export type IdleState = { status: 'idle' };
export type FormState =
  | IdleState
  /** `field` is the name of the input the message is about. */
  | { status: 'error'; message: string; field?: string }
  | { status: 'success'; message: string };

/** Authenticator set-up: what to show once, after the password. */
export type EnrolState =
  | FormState
  | { status: 'started'; qr: { size: number; path: string }; manualKey: string; backupCodes: string[] };

/** The staff screen: a new temporary password is shown once. */
export type StaffFormState = FormState | { status: 'password'; name: string; temporaryPassword: string };

/**
 * A pricing save. `target` is the item and version the next save from the same form starts from.
 * `reload` marks a screen that is out of step: reloading shows the current values.
 */
export type PricingFormState =
  | IdleState
  | { status: 'error'; message: string; field?: string; reload?: boolean }
  | {
      status: 'saved';
      message: string;
      target?: { id?: string; version: number };
      /** Waiting changes that archiving set aside. */
      setAside?: { prices: number; offers: number };
    };

/** A suggested product code, or why there is none. */
export type CodeState = { status: 'code'; code: string } | { status: 'error'; message: string };

/** The Owner's answer to a request. */
export type DecisionState =
  | IdleState
  | { status: 'success'; requestId: string; message: string }
  | { status: 'error'; requestId: string; message: string; field?: 'note'; reload?: boolean };

/** The Owner's answer to several requests at once: how many were decided, and which were skipped and why. */
export type BatchDecisionState =
  | IdleState
  | { status: 'done'; message: string; done: number; skipped: { id: string; name: string; message: string }[] }
  | { status: 'error'; message: string; reload?: boolean };

/** One call of approving or rejecting a batch; see `decideBatch`. */
export type BatchStepState =
  | {
      status: 'done';
      done: number;
      decided: string[];
      remaining: number;
      newer: number;
      skipped: { id: string; name: string; message: string; gone?: boolean }[];
    }
  | { status: 'error'; message: string; reload?: boolean };

/** Publishing many prices: how many were saved or sent for approval, and each one left out with its reason. */
export type PublishState =
  | IdleState
  | { status: 'done'; mode: 'applied' | 'requested'; message: string; done: number; skipped: { name: string; message: string }[] }
  | { status: 'error'; message: string; reload?: boolean };

export const IDLE: IdleState = { status: 'idle' };

export const failed = (message: string, field?: string): { status: 'error'; message: string; field?: string } => ({
  status: 'error',
  message,
  ...(field ? { field } : {}),
});
