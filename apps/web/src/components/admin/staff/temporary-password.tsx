'use client';

import { Button } from '@argiva/ui';
import { useEffect, useRef } from 'react';
import styles from '../admin.module.css';

/** A new temporary password, on screen only until "Done". It is not kept anywhere in the browser. */
export function TemporaryPassword({ name, password, onDone }: { name: string; password: string; onDone: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, [password]);

  return (
    <div className={styles.notice}>
      <h3 ref={heading} tabIndex={-1}>
        Temporary password for {name}
      </h3>
      <p className={styles.secret}>{password}</p>
      <p>
        It is shown only once. Give it to them in person or by phone. They must choose their own password when they first
        sign in with it. Ask them not to use an old one again.
      </p>
      <Button variant="outline" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
