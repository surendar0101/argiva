'use client';

import { ProductLink } from '../../../modules/products/nav';
import { Button } from '@argiva/ui';
import { useEffect, useRef } from 'react';
import styles from '../admin.module.css';
import type { PricingFormState } from '../form-state';
import { LinkPending } from '../frame/waiting';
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

/**
 * What a save did, announced and brought into view. The message area is always there, so it is heard.
 * `takeFocus` false announces it and leaves focus where it is. `reviewLink` follows a saved change that
 * can make prices out of date (a rate, charge, rounding or GST in use now) with the way to review them.
 */
export function SaveStatus({
  state,
  pending,
  takeFocus = true,
  reviewLink = false,
}: {
  state: PricingFormState;
  pending: boolean;
  takeFocus?: boolean;
  reviewLink?: boolean;
}) {
  const message = useRef<HTMLParagraphElement>(null);
  const saved = !pending && state.status === 'saved' ? state.message : '';
  useEffect(() => {
    if (saved && takeFocus) message.current?.focus();
  }, [saved, state, takeFocus]);
  return (
    <>
      <p ref={message} className={saved ? styles.success : styles.quiet} role="status" tabIndex={-1}>
        {saved}
      </p>
      {saved && reviewLink ? (
        <p className={styles.links}>
          Saved prices do not change by themselves. <ProductLink href="/admin/prices">Review the prices<LinkPending /></ProductLink>
        </p>
      ) : null}
    </>
  );
}
