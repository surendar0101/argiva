'use client';

import Link, { useLinkStatus } from 'next/link';
import type { ComponentProps } from 'react';
import styles from './tap-link.module.css';

/** Inside a `Link`, so it can read that link's own loading state. */
function Tap({ children }: { children: ComponentProps<typeof Link>['children'] }) {
  const { pending } = useLinkStatus();
  return (
    <span className={styles.tap} data-pending={pending ? 'true' : undefined}>
      {children}
    </span>
  );
}

/** `next/link` that pulses softly while its page is on the way, so a tap is never met with nothing. */
export function TapLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      <Tap>{children}</Tap>
    </Link>
  );
}
