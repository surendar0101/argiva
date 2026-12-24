'use client';

import type { MouseEvent, ReactNode } from 'react';
import { PreviewCartProvider } from '../../../components/cart/cart-context';
import { ToastProvider, useToast } from '../../../components/shop/toast';

/**
 * Stops a tap on a link, or on anything in the shop's header, before the control hears of it. A link
 * within the page (the skip link) still works.
 */
function ActionsOff({ children }: { children: ReactNode }) {
  const { say } = useToast();
  function stop(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as Element;
    if (!target.closest('a:not([href^="#"]), header button')) return;
    event.preventDefault();
    event.stopPropagation();
    say('Links are off in a preview.');
  }
  return (
    <div onClickCapture={stop} onAuxClickCapture={stop}>
      {children}
    </div>
  );
}

/** Around the shop's parts in a preview: an empty bag that stays empty, and links that go nowhere. */
export function PreviewProvider({ children }: { children: ReactNode }) {
  return (
    <PreviewCartProvider>
      <ToastProvider>
        <ActionsOff>{children}</ActionsOff>
      </ToastProvider>
    </PreviewCartProvider>
  );
}
