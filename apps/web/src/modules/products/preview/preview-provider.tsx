'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { PreviewCartProvider } from '../../../components/cart/preview-cart-provider';
import { ToastProvider, useToast } from '../../../components/shop/toast';
import { REFRESH, SAY } from './facts';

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

/** Inside the band page's frame, what a tap did is said on the band, not as a shop message. */
function toBand(message: string): boolean {
  if (window.parent === window) return false;
  window.parent.postMessage({ type: SAY, message }, window.location.origin);
  return true;
}

/**
 * Reads the page again when the band page asks. React keeps what the person chose (a size, an open
 * fold), which loading the frame afresh would not.
 */
function RefreshWhenAsked() {
  const router = useRouter();
  useEffect(() => {
    const asked = (event: MessageEvent) => {
      if (window.parent === window || event.source !== window.parent || event.origin !== window.location.origin) return;
      if ((event.data as { type?: unknown } | null)?.type === REFRESH) router.refresh();
    };
    window.addEventListener('message', asked);
    return () => window.removeEventListener('message', asked);
  }, [router]);
  return null;
}

/** Around the shop's parts in a preview: an empty bag that stays empty, and links that go nowhere. */
export function PreviewProvider({ children }: { children: ReactNode }) {
  return (
    <PreviewCartProvider>
      <ToastProvider onSay={toBand}>
        <RefreshWhenAsked />
        <ActionsOff>{children}</ActionsOff>
      </ToastProvider>
    </PreviewCartProvider>
  );
}
