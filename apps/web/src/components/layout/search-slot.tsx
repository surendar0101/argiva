'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ComponentType, type MouseEvent } from 'react';
import type { SearchPanelProps } from '../shop/search-panel';
import { TapLink } from './tap-link';
import styles from './shop-header.module.css';

export type SearchSlotProps = Omit<SearchPanelProps, 'onClose'>;

/** The panel's code is fetched when it is first wanted, so no page waits for it. */
const loadPanel = () => import('../shop/search-panel').then((module) => module.SearchPanel);

/**
 * The header's search: a link to the search page, which works with no script. With script a plain
 * tap opens the search panel over the page instead.
 */
export function SearchSlot(props: SearchSlotProps) {
  const router = useRouter();
  const [Panel, setPanel] = useState<ComponentType<SearchPanelProps> | null>(null);
  const link = useRef<HTMLAnchorElement>(null);

  // The header stays from page to page, so a page change (Back included) takes the panel with it.
  const pathname = usePathname();
  const [pageOf, setPageOf] = useState(pathname);
  if (pageOf !== pathname) {
    setPageOf(pathname);
    setPanel(null);
  }
  /** Counts page changes, so code that arrives after one does not open the panel. */
  const visit = useRef(0);
  useEffect(() => {
    visit.current += 1;
  }, [pathname]);

  function openPanel(event: MouseEvent<HTMLAnchorElement>) {
    // A new tab or window stays a new tab or window.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const from = visit.current;
    loadPanel().then(
      (panel) => {
        if (visit.current === from) setPanel(() => panel);
      },
      () => {
        if (visit.current === from) router.push('/search');
      },
    );
  }

  // Focus goes back once the panel is gone: while its dialog is still modal, the header cannot take it.
  const returnFocus = useRef(false);
  useEffect(() => {
    if (Panel || !returnFocus.current) return;
    returnFocus.current = false;
    link.current?.focus();
  }, [Panel]);

  function closePanel() {
    returnFocus.current = true;
    setPanel(null);
  }

  const warm = () => void loadPanel().catch(() => undefined);

  return (
    <>
      <TapLink
        ref={link}
        href="/search"
        className={styles.tool}
        aria-label="Search"
        aria-haspopup="dialog"
        onClick={openPanel}
        onPointerEnter={warm}
        onFocus={warm}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m15.5 15.5 5 5" />
        </svg>
      </TapLink>
      {Panel ? <Panel {...props} onClose={closePanel} /> : null}
    </>
  );
}
