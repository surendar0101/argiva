/**
 * Asks before a page is left while something would really be lost (spec 2.11): a change the device
 * does not keep, or a save on its way. It covers links within the admin, Back, and closing the tab.
 */
import { useEffect, useRef, useState } from 'react';
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import type { SaveEngineOptions } from '../saves/engine';
import { useSaves } from '../saves/use-field';
import styles from './page.module.css';

/** A save that arrives within this is waited for without a sheet. */
const QUICK_MS = 1000;
/** Marks the extra step put into the history, which is what Back takes away first. */
const GUARD = 'argivaGuard';
const onGuard = () => Boolean((window.history.state as Record<string, unknown> | null)?.[GUARD]);

export function LeaveGuard({ wait }: { wait: SaveEngineOptions['wait'] }) {
  const engine = useSaves();
  const [count, setCount] = useState<number | null>(null);
  const answer = useRef<{ stay: () => void; leave: () => void } | null>(null);

  useEffect(() => {
    const atRisk = () => {
      const page = engine.page();
      return !page.gone && (page.sending || (page.unsaved > 0 && !page.keptOnDevice));
    };
    /** Where the person asked to go, while they are held here. */
    let going: (() => void) | null = null;
    let cancel = () => {};
    let passing = false;
    const forget = () => {
      going = null;
      cancel();
      setCount(null);
    };
    const go = () => {
      const run = going;
      forget();
      run?.();
    };
    const open = () => setCount(Math.max(1, engine.page().unsaved));
    const ask = (run: () => void) => {
      forget();
      going = run;
      if (engine.page().keptOnDevice) cancel = wait(QUICK_MS, open);
      else open();
    };
    answer.current = { stay: forget, leave: go };

    /** The page the extra history step stands on, while the person is on that step. */
    let guarded: string | null = onGuard() ? window.location.href : null;
    const arm = () => {
      if (guarded || !atRisk()) return;
      window.history.pushState({ ...(window.history.state as Record<string, unknown> | null), [GUARD]: true }, '');
      guarded = window.location.href;
    };
    const back = () => {
      const from = guarded;
      guarded = onGuard() ? window.location.href : null;
      // Not a step back off the extra one.
      if (from === null || guarded || window.location.href !== from) return;
      if (!atRisk()) return window.history.back();
      arm();
      ask(() => window.history.go(-2));
    };

    const unload = (event: BeforeUnloadEvent) => {
      if (!atRisk()) return;
      event.preventDefault();
      // Older browsers ask only when this is set.
      event.returnValue = '';
    };
    const click = (event: MouseEvent) => {
      if (passing || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element).closest?.<HTMLAnchorElement>('a[href]');
      if (!anchor || (anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href);
      if (url.origin !== window.location.origin || !/^\/admin(\/|$)/.test(url.pathname)) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (!atRisk()) return;
      // Before the link's own handlers: they run when it is followed after all.
      event.preventDefault();
      event.stopPropagation();
      ask(() => {
        if (!anchor.isConnected) return window.location.assign(anchor.href);
        passing = true;
        anchor.click();
        passing = false;
      });
    };

    const changed = () => {
      arm();
      if (!going || atRisk()) return;
      // The next save may be about to start.
      window.setTimeout(() => {
        if (going && !atRisk()) go();
      }, 0);
    };
    const stop = engine.subscribe(changed);
    window.addEventListener('beforeunload', unload);
    window.addEventListener('click', click, true);
    window.addEventListener('popstate', back);
    return () => {
      stop();
      cancel();
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener('click', click, true);
      window.removeEventListener('popstate', back);
    };
  }, [engine, wait]);

  if (count === null) return null;
  return (
    <ModalSheet title={`${count} ${count === 1 ? 'change' : 'changes'} not saved`} onClose={() => answer.current?.stay()}>
      <p className={styles.lead}>If you leave now, what is not saved yet may be lost.</p>
      <div className={styles.sheetActions}>
        <button type="button" className={styles.primary} onClick={() => answer.current?.stay()}>
          Stay
        </button>
        <button type="button" className={styles.button} onClick={() => answer.current?.leave()}>
          Leave without saving
        </button>
      </div>
    </ModalSheet>
  );
}
