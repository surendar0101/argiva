'use client';

import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { isPreviewFramePath } from '../../../security-headers';
import { currentChoice, DARK_DEVICE, resolveMode, subscribeToChoice } from './mode';
import { ModeScript } from './mode-script';
import styles from './mode.module.css';

/** Turns transitions off for the frame in which the colours change. */
function switching(wrapper: HTMLElement) {
  wrapper.setAttribute('data-admin-switching', '');
  // Two frames: the first callback runs before the new colours have been painted.
  requestAnimationFrame(() => requestAnimationFrame(() => wrapper.removeAttribute('data-admin-switching')));
}

/**
 * The wrapper every admin screen sits in. The admin's colours apply inside it and nowhere else. The
 * server writes 'light', which is what stays where scripts are off; the inline script corrects it on
 * a full load, and the effect below after a move inside the app and whenever the choice or the device
 * changes. React leaves the attribute alone after that, because its own value never changes.
 */
export function AdminLook({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // The shop page inside a preview must look as the shop does, so it wears none of this.
  const shop = isPreviewFramePath(usePathname() ?? '');

  useLayoutEffect(() => {
    const wrapper = ref.current;
    if (!wrapper) return;
    const device = window.matchMedia(DARK_DEVICE);
    // The browser's own colour (its address bar): the admin's top bar. First in the head, so that it
    // wins over any the site has, and those are left as they are.
    const themeColour = document.createElement('meta');
    themeColour.name = 'theme-color';
    document.head.prepend(themeColour);
    const set = () => {
      wrapper.setAttribute('data-admin-mode', resolveMode(currentChoice(), device.matches));
      themeColour.content = getComputedStyle(wrapper).getPropertyValue('--admin-surface').trim();
    };
    const change = () => {
      const before = wrapper.getAttribute('data-admin-mode');
      if (before !== resolveMode(currentChoice(), device.matches)) switching(wrapper);
      set();
    };
    set();
    const unsubscribe = subscribeToChoice(change);
    device.addEventListener('change', change);
    return () => {
      unsubscribe();
      device.removeEventListener('change', change);
      themeColour.remove();
    };
  }, [shop]);

  if (shop) return children;
  return (
    <div ref={ref} className={styles.look} data-admin-mode="light" suppressHydrationWarning>
      <ModeScript />
      {children}
    </div>
  );
}
