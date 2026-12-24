'use client';

import { useEffect } from 'react';

/**
 * The shop page of a preview, opened as a page of its own, goes to its band page. The proxy does this
 * for a browser that says what it is loading (Sec-Fetch-Dest); this is for one that does not.
 */
export function leaveOwnPage(win: Pick<Window, 'parent' | 'location'>): void {
  if (win.parent !== win) return;
  const { pathname, search } = win.location;
  win.location.replace(`${pathname.replace(/\/frame$/, '')}${search}`);
}

export function LeaveOwnPage() {
  useEffect(() => leaveOwnPage(window), []);
  return null;
}
