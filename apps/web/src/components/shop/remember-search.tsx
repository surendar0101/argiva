'use client';

import { useEffect } from 'react';
import { rememberSearch } from '../../lib/recent-searches';

/** On the results page: the words were submitted, so this device remembers them. */
export function RememberSearch({ words }: { words: string }) {
  useEffect(() => rememberSearch(words), [words]);
  return null;
}
