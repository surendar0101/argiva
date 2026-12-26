'use client';

import { useState } from 'react';
import type { Viewer } from '../../server/auth/guard';
import { realDesk } from './desk';
import { PricesScreen, type PricesContent } from './screen';

/** The Prices screen on the server. The desk holds functions, so it is made here in the browser. */
export function RealPrices({ viewer, content }: { viewer: { id: string; role: Viewer['role'] }; content: PricesContent }) {
  const [desk] = useState(() => realDesk(viewer));
  return <PricesScreen desk={desk} content={content} />;
}
