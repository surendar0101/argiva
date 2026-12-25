'use client';

import { Button } from '@argiva/ui';
import { useRef, type ReactNode } from 'react';
import { AdminForm } from '../admin-form';
import styles from '../admin.module.css';
import type { PricingFormState } from '../form-state';
import { newToken } from '../../../lib/new-token';
import { ReloadOffer, SaveStatus } from '../pricing/save-status';
import { useAdminAction } from '../use-admin-action';
import { useHydrated } from '../use-hydrated';

export type FormAction = (data: FormData) => Promise<PricingFormState>;

/** One small form on a product or list screen: what was saved or why not, announced beside it. */
export function StepForm({
  action,
  submitLabel,
  clearOnSave,
  children,
}: {
  action: FormAction;
  submitLabel: string;
  clearOnSave?: boolean;
  children: ReactNode;
}) {
  const { state, pending, run } = useAdminAction(action);
  return (
    <div className={styles.form}>
      <AdminForm state={state} pending={pending} onSubmit={run} submitLabel={submitLabel} {...(clearOnSave ? { clearOn: 'saved' } : {})}>
        {state.status === 'error' && state.reload ? <ReloadOffer /> : null}
        {children}
      </AdminForm>
      <SaveStatus state={state} pending={pending} />
    </div>
  );
}

export interface ActionButton {
  label: string;
  action: FormAction;
  fields: Record<string, string | number>;
  /** Sends a `token` too, the same one for every tap on this button for this thing, so it is done once. */
  once?: boolean;
}

/**
 * Buttons that act at once. They share one answer, which stays on screen while the buttons change
 * with what the thing now is.
 */
export function ActionButtons({ buttons }: { buttons: ActionButton[] }) {
  const tokens = useRef(new Map<string, string>());
  const { state, pending, run } = useAdminAction((button: ActionButton) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(button.fields)) data.set(name, String(value));
    if (button.once) {
      const key = JSON.stringify(button.fields);
      const token = tokens.current.get(key) ?? newToken();
      tokens.current.set(key, token);
      data.set('token', token);
    }
    return button.action(data);
  });
  const hydrated = useHydrated();
  return (
    <div className={styles.form}>
      {!pending && state.status === 'error' ? (
        <>
          <p className={styles.error} role="alert">
            {state.message}
          </p>
          {state.reload ? <ReloadOffer /> : null}
        </>
      ) : null}
      {buttons.length > 0 ? (
        <div className={styles.actions}>
          {buttons.map((button) => (
            <Button
              key={button.label}
              variant="outline"
              disabled={!hydrated}
              aria-disabled={pending || undefined}
              onClick={() => {
                if (!pending) run(button);
              }}
            >
              {button.label}
            </Button>
          ))}
        </div>
      ) : null}
      <SaveStatus state={state} pending={pending} />
    </div>
  );
}
