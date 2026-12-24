'use client';

import { useEffect } from 'react';
import { noteSignedIn } from '../../lib/kept-database';

/**
 * On every signed-in screen: notes who is signed in on this device, so that pages open in other tabs
 * can tell, and removes changes another person left on it. Their own stay, to be sent.
 */
export function OwnKeptChanges({ person }: { person: string }) {
  useEffect(() => noteSignedIn(person), [person]);
  return null;
}
