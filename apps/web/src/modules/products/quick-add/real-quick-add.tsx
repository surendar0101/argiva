'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Viewer } from '../../../server/auth/guard';
import { realQuickAddDesk } from './desk';
import { QuickAdd, type QuickAddProps } from './quick-add';

/** Quick add filled with the server. */
export function RealQuickAdd({ viewer, ...props }: Omit<QuickAddProps, 'desk' | 'leave'> & { viewer: { id: string; role: Viewer['role'] } }) {
  const router = useRouter();
  const [desk] = useState(() => realQuickAddDesk(viewer));
  /** Gone as soon as it is left, and a new, empty one if Add is pressed again on this page. */
  const [left, setLeft] = useState(false);
  if (left) return null;
  return (
    <QuickAdd
      {...props}
      desk={desk}
      leave={(to) => {
        setLeft(true);
        router.replace(to);
      }}
    />
  );
}
