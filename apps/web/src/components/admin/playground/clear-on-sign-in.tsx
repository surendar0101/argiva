'use client';

import { useEffect } from 'react';
import { clearPractice, deviceStorage } from './clear-practice';
import { forgetBaseline } from './cleared-baseline';

/**
 * On the sign-in page, which only someone signed out is shown: covers a session that ended by
 * itself, and the next person on the same device.
 */
export function ClearPracticeOnLoad() {
  useEffect(() => {
    clearPractice(deviceStorage());
    // This page did the clearing, so a screen opened after signing in starts afresh.
    forgetBaseline();
  }, []);
  return null;
}
