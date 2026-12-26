'use client';

import { useEffect } from 'react';
import { forgetSignOutNoteAction } from '../../../app/admin/sign-out-action';
import { clearPriceWork } from '../../../lib/clear-price-work';
import { currentPerson, LEAVING, noteSignedOut } from '../../../lib/kept-database';
import { clearPractice, deviceStorage } from './clear-practice';
import { forgetBaseline } from './cleared-baseline';

/**
 * On the sign-in page, which only someone signed out is shown: covers a session that ended by
 * itself, and the next person on the same device. Changes not saved yet are removed only after a
 * sign-out (`signedOut`, or one that was still on its way): a session that merely ended keeps them.
 */
export function ClearPracticeOnLoad({ signedOut = false }: { signedOut?: boolean }) {
  useEffect(() => {
    if (signedOut || currentPerson() === LEAVING) {
      noteSignedOut();
      clearPriceWork();
    }
    // Used once. If this fails, the note ends by itself within a minute.
    if (signedOut) void forgetSignOutNoteAction().catch(() => {});
    clearPractice(deviceStorage());
    // This page did the clearing, so a screen opened after signing in starts afresh.
    forgetBaseline();
  }, [signedOut]);
  return null;
}
