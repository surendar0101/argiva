'use client';

import { Button } from '@argiva/ui';
import styles from '../../components/admin/admin.module.css';

export default function AdminError({ retry }: { retry: () => void }) {
  return (
    <main className={styles.step}>
      <div className={styles.form} role="alert">
        <h1>Something went wrong</h1>
        <p>Your last change may not have been saved. Try again in a moment.</p>
        <Button onClick={() => retry()}>Try again</Button>
      </div>
    </main>
  );
}
