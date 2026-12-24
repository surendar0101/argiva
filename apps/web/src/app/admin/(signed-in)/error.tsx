'use client';

import { Button } from '@argiva/ui';
import styles from '../../../components/admin/admin.module.css';
import { PageHeader } from '../../../components/admin/frame/page-header';

/** A page that fails keeps the menu. The frame supplies `main`. */
export default function SignedInError({ retry }: { retry: () => void }) {
  return (
    <div className={styles.form} role="alert">
      <PageHeader title="Something went wrong" />
      <p>Your last change may not have been saved. Try again in a moment.</p>
      <Button onClick={() => retry()}>Try again</Button>
    </div>
  );
}
