'use client';

import { useCallback, useEffect, useState } from 'react';
import { deviceStorage } from './clear-practice';
import { clearedSinceOpen, forgetBaseline } from './cleared-baseline';

export { forgetBaseline };

/**
 * Whether practice has been cleared since this page opened, in another tab. Such a page still holds
 * what it showed, so it must not keep any of it on the device again. `check` asks the device now,
 * for use before every write; the page also asks when told of a change and when it is shown again.
 */
export function useCleared() {
  const [storage] = useState(deviceStorage);
  const [cleared, setCleared] = useState(false);

  const check = useCallback(() => {
    const now = clearedSinceOpen(storage);
    if (now) setCleared(true);
    return now;
  }, [storage]);

  useEffect(() => {
    // Read once the page is running, never while it is drawn. A clearing that happened while no
    // screen was open is told straight after.
    if (clearedSinceOpen(storage)) queueMicrotask(check);
    window.addEventListener('storage', check);
    window.addEventListener('pageshow', check);
    return () => {
      window.removeEventListener('storage', check);
      window.removeEventListener('pageshow', check);
    };
  }, [check, storage]);

  return { cleared, check };
}
