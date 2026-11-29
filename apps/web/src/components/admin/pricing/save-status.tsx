'use client';

import { Button } from '@argiva/ui';
import { useEffect, useRef } from 'react';
import styles from '../admin.module.css';
import type { PricingFormState } from '../form-state';
import { reloadPage } from '../navigate';

/** Offered when the screen is out of step with what is saved. Nothing is reloaded without asking. */
export function ReloadOffer() {
  return (
    <div className={styles.notice}>
      <p>
        Reloading shows the current values and clears what you typed here, so note down anything you want to keep first.
      </p>
      <Button variant="outline" onClick={reloadPage}>
        Reload this page
      </Button>
    </div>
  );
}

/** What a save did, announced and brought into view. The message area is always there, so it is heard. */
export function SaveStatus({ state, pending }: { state: PricingFormState; pending: boolean }) {
  const message = useRef<HTMLParagraphElement>(null);
  const saved = !pending && state.status === 'saved' ? state.message : '';
  useEffect(() => {
    if (saved) message.current?.focus();
  }, [saved, state]);
  return (
    <p ref={message} className={saved ? styles.success : styles.quiet} role="status" tabIndex={-1}>
      {saved}
    </p>
  );
}
