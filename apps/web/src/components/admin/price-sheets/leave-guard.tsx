'use client';

/**
 * Asks before a page is left while something would really be lost. It covers links within the
 * admin, Back, and closing the tab. The page says what is at risk and draws the sheet.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Marks the extra step put into the history, which is what Back takes away first. */
const GUARD = 'argivaGuard';
const onGuard = () => Boolean((window.history.state as Record<string, unknown> | null)?.[GUARD]);
/**
 * The page the extra step stands on, for a guard mounted again on the same page: a refresh by Next
 * rewrites the history state without the mark, and a second extra step would be added.
 */
const standing = new WeakMap<object, string | null>();

/** The open page's guard, for what would drop its typing without being a link (Practice). */
let guard: ((run: () => void) => void) | null = null;
export const unlessTyped = (run: () => void) => (guard ? guard(run) : run());

/** What the sheet can answer. */
export interface Leaving {
  stay: () => void;
  leave: () => void;
  /** Puts the sheet away while the work is saved; `saved` then decides. */
  hide: () => void;
  saved: (all: boolean) => void;
}

export interface LeaveGuardProps<T> {
  atRisk: () => boolean;
  /** Where Back goes when the tab has nothing to go back to. */
  fallback: () => void;
  /** What the sheet is drawn from, read when it opens. */
  snapshot: () => T;
  /** The sheet. */
  children: (asked: T, leaving: Leaving) => ReactNode;
  /** For work that changes without the page drawing again. The extra history step is then taken on a change only. */
  subscribe?: ((changed: () => void) => () => void) | undefined;
  /** What was being sent came back unsaved: the person stays, and sees it. */
  refused?: (() => boolean) | undefined;
  /** Waits a moment before asking; returns how to stop waiting, or null to ask at once. */
  hold?: ((open: () => void) => (() => void) | null) | undefined;
  /** Stands for the page, when the guard can be mounted again on it. */
  memory?: object | undefined;
}

export function LeaveGuard<T>(props: LeaveGuardProps<T>) {
  const [asked, setAsked] = useState<{ value: T; leaving: Leaving } | null>(null);
  const [own] = useState(() => ({}));
  const memory = props.memory ?? own;
  const latest = useRef(props);
  const arming = useRef(() => {});
  // Work held in React state shows only when the page draws again.
  useEffect(() => {
    latest.current = props;
    if (!props.subscribe) arming.current();
  });

  useEffect(() => {
    const atRisk = () => latest.current.atRisk();
    /** Where the person asked to go, while they are held here. */
    let going: (() => void) | null = null;
    let cancel = () => {};
    let passing = false;
    const forget = () => {
      going = null;
      cancel();
      setAsked(null);
    };
    const go = () => {
      const run = going;
      forget();
      run?.();
    };
    const leaving: Leaving = {
      stay: forget,
      leave: go,
      hide: () => setAsked(null),
      saved: (all) => {
        if (!all) forget();
        // Something else may still be unsaved: asked about again.
        else if (atRisk()) open();
        else if (latest.current.refused?.()) forget();
        else go();
      },
    };
    function open() {
      setAsked({ value: latest.current.snapshot(), leaving });
    }
    const ask = (run: () => void) => {
      forget();
      going = run;
      const waiting = latest.current.hold?.(open);
      if (waiting) cancel = waiting;
      else open();
    };

    const before = (run: () => void) => (atRisk() ? ask(run) : run());
    guard = before;

    /** The page the extra history step stands on, while the person is on that step. */
    let guarded: string | null = standing.get(memory) ?? (onGuard() ? window.location.href : null);
    const arm = () => {
      if (guarded || !atRisk()) return;
      window.history.pushState({ ...(window.history.state as Record<string, unknown> | null), [GUARD]: true }, '');
      guarded = window.location.href;
    };
    arming.current = arm;
    if (!latest.current.subscribe) arm();
    const back = () => {
      const from = guarded;
      guarded = onGuard() ? window.location.href : null;
      // Not a step back off the extra one.
      if (from === null || guarded || window.location.href !== from) return;
      if (!atRisk()) return window.history.back();
      arm();
      // Two entries are this page and the extra step: a tab opened here has nothing to go back to.
      ask(() => (window.history.length > 2 ? window.history.go(-2) : latest.current.fallback()));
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
      // Practice keeps its place after "#/", so those links do leave the page.
      if (url.pathname === window.location.pathname && url.search === window.location.search && !url.hash.startsWith('#/')) return;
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
        if (!going || atRisk()) return;
        if (latest.current.refused?.()) forget();
        else go();
      }, 0);
    };
    const stop = latest.current.subscribe?.(changed);
    window.addEventListener('beforeunload', unload);
    window.addEventListener('click', click, true);
    window.addEventListener('popstate', back);
    return () => {
      standing.set(memory, guarded);
      if (guard === before) guard = null;
      arming.current = () => {};
      stop?.();
      cancel();
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener('click', click, true);
      window.removeEventListener('popstate', back);
    };
  }, [memory]);

  return asked ? props.children(asked.value, asked.leaving) : null;
}
