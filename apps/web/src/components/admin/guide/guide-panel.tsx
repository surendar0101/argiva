'use client';

import { Button } from '@argiva/ui';
import Link from 'next/link';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import styles from '../admin.module.css';
import type { FormState } from '../form-state';
import { deviceStorage, hasTried, hasTriedProducts } from '../playground/practice-store';
import { useAdminAction } from '../use-admin-action';
import { useHydrated } from '../use-hydrated';
import guide from './guide.module.css';
import type { GuideStep } from './steps';
import { LinkPending } from '../frame/waiting';

/** Another tab of this browser may tick the playground step. */
function watchStorage(changed: () => void) {
  window.addEventListener('storage', changed);
  return () => window.removeEventListener('storage', changed);
}

/** The getting-started checklist on Today. It can be skipped and shown again. */
export function GuidePanel({
  userId,
  dismissed,
  steps,
  skip,
  show,
}: {
  userId: string;
  dismissed: boolean;
  steps: GuideStep[];
  skip: () => Promise<FormState>;
  show: () => Promise<FormState>;
}) {
  const { state, pending, run } = useAdminAction<FormState, 'skip' | 'show'>((what) => (what === 'skip' ? skip() : show()));
  const hydrated = useHydrated();
  // False in the server's HTML; read from the device once the page is running.
  const tried = useSyncExternalStore(
    watchStorage,
    () => hasTried(deviceStorage(), userId),
    () => false,
  );
  const triedProducts = useSyncExternalStore(
    watchStorage,
    () => hasTriedProducts(deviceStorage(), userId),
    () => false,
  );
  const answer = useRef<HTMLParagraphElement>(null);
  const done = (step: GuideStep) =>
    step.done === 'device' ? tried : step.done === 'device-products' ? triedProducts : step.done;
  const finished = steps.filter(done).length;
  const success = !pending && state.status === 'success' ? state.message : '';

  useEffect(() => {
    if (success) answer.current?.focus();
  }, [success, dismissed]);

  const button = (what: 'skip' | 'show', label: string) => (
    <Button
      variant="outline"
      disabled={!hydrated}
      aria-disabled={pending || undefined}
      onClick={() => {
        if (!pending) run(what);
      }}
    >
      {label}
    </Button>
  );

  return (
    <div className={guide.guide}>
      {dismissed ? (
        <div className={guide.start}>{button('show', 'Show the getting-started guide')}</div>
      ) : (
        <section className={guide.guide} aria-labelledby="getting-started">
          <h2 id="getting-started">Getting started</h2>
          <p className={styles.hint}>
            {finished === steps.length ? 'All steps are done.' : `${finished} of ${steps.length} steps done.`}
          </p>
          <ol className={styles.people} aria-label="Getting started steps">
            {steps.map((step) => (
              <li key={step.id} className={styles.card}>
                <p className={guide.title}>
                  <span className={done(step) ? guide.done : guide.todo}>{done(step) ? 'Done' : 'To do'}</span>{' '}
                  <strong>{step.title}</strong>
                </p>
                <p className={styles.hint}>{step.text}</p>
                <p className={styles.links}>
                  <Link href={step.href}>{step.linkLabel}<LinkPending /></Link>
                </p>
              </li>
            ))}
          </ol>
          <div className={guide.start}>{button('skip', finished === steps.length ? 'Hide the guide' : 'Skip the guide')}</div>
        </section>
      )}
      <p ref={answer} className={success ? styles.success : styles.quiet} role="status" tabIndex={-1}>
        {success}
      </p>
      {!pending && state.status === 'error' ? (
        <p className={styles.error} role="alert">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
