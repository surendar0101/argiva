'use client';

import { useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { PreviewCartProvider } from '../../../components/cart/preview-cart-provider';
import { ToastProvider, useToast } from '../../../components/shop/toast';

const unchanging = () => () => {};

/**
 * Stops a tap on a link, or on anything in the shop's header, before the control hears of it. A link
 * within the page (the skip link) still works. Until the script has loaded nothing here can listen,
 * and the frame's sandbox cannot stop a link from loading inside the frame, so the page as sent is
 * inert: it looks the same and takes no tap.
 */
function ActionsOff({ children }: { children: ReactNode }) {
  const { say } = useToast();
  // False in the page as the server sends it, true once this runs in the browser.
  const listening = useSyncExternalStore(unchanging, () => true, () => false);
  function stop(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as Element;
    if (!target.closest('a:not([href^="#"]), header button')) return;
    event.preventDefault();
    event.stopPropagation();
    say('Links are off in a preview.');
  }
  return (
    <div inert={!listening} onClickCapture={stop} onAuxClickCapture={stop}>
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
