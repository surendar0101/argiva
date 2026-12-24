'use client';

import { Button } from '@argiva/ui';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import styles from '../admin.module.css';
import type { FormState } from '../form-state';
import { useAdminAction } from '../use-admin-action';
import { useHydrated } from '../use-hydrated';
import guide from './guide.module.css';
import { LinkPending } from '../frame/waiting';

/** Brings the guide back to Today, from the Help page. */
export function ShowGuide({ show }: { show: () => Promise<FormState> }) {
  const { state, pending, run } = useAdminAction<FormState, null>(() => show());
  const hydrated = useHydrated();
  const answer = useRef<HTMLParagraphElement>(null);
  const success = !pending && state.status === 'success' ? state.message : '';

  useEffect(() => {
    if (success) answer.current?.focus();
  }, [success, state]);

  return (
    <div className={guide.guide}>
      <div className={guide.start}>
        <Button
          variant="outline"
          disabled={!hydrated}
          aria-disabled={pending || undefined}
          onClick={() => {
            if (!pending) run(null);
          }}
        >
          Show the getting-started guide again
        </Button>
      </div>
      <p ref={answer} className={success ? styles.success : styles.quiet} role="status" tabIndex={-1}>
        {success}
      </p>
      {success ? (
        <p className={styles.links}>
          <Link href="/admin">Go to Today<LinkPending /></Link>
        </p>
      ) : null}
      {!pending && state.status === 'error' ? (
        <p className={styles.error} role="alert">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
