/**
 * Asks before a page is left while something would really be lost (spec 2.11): a change the device
 * does not keep, or a save on its way. It covers links within the admin, Back, and closing the tab.
 */
import { useProductRouter } from '../nav';
import { useEffect, useRef, useState } from 'react';
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import type { SaveEngineOptions } from '../saves/engine';
import { useSaves } from '../saves/use-field';
import { useDrafts } from './drafts';
import styles from './page.module.css';

/** A save that arrives within this is waited for without a sheet. */
const QUICK_MS = 1000;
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

export function LeaveGuard({ wait }: { wait: SaveEngineOptions['wait'] }) {
  const engine = useSaves();
  const { drafts } = useDrafts();
  const router = useProductRouter();
  const [count, setCount] = useState<number | null>(null);
  const answer = useRef<{ stay: () => void; leave: () => void; saved: (all: boolean) => void } | null>(null);

  useEffect(() => {
    const fieldsAtRisk = () => {
      const page = engine.page();
      return page.sending || (page.unsaved > 0 && !page.keptOnDevice);
    };
    const atRisk = () => !engine.page().gone && (drafts.count().any || fieldsAtRisk());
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
    const open = () => setCount(Math.max(drafts.count().any ? 0 : 1, engine.page().unsaved));
    const ask = (run: () => void) => {
      forget();
      going = run;
      if (engine.page().keptOnDevice && !drafts.count().any) cancel = wait(QUICK_MS, open);
      else open();
    };
    answer.current = {
      stay: forget,
      leave: go,
      saved: (all) => {
        if (!all) forget();
        // A field the device cannot keep may still be unsaved: asked about again.
        else if (atRisk()) open();
        // A clash or a refusal: the person stays, and sees it.
        else if (engine.page().notSaved) forget();
        else go();
      },
    };

    const before = (run: () => void) => (atRisk() ? ask(run) : run());
    guard = before;

    /** The page the extra history step stands on, while the person is on that step. */
    let guarded: string | null = standing.get(drafts) ?? (onGuard() ? window.location.href : null);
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
      // Two entries are this page and the extra step: a tab opened here has nothing to go back to.
      ask(() => (window.history.length > 2 ? window.history.go(-2) : router.replace('/admin/products')));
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
        // Came back as a clash or a refusal: the person stays, and sees it.
        if (engine.page().notSaved) forget();
        else go();
      }, 0);
    };
    const stop = engine.subscribe(changed);
    const stopDrafts = drafts.subscribe(changed);
    window.addEventListener('beforeunload', unload);
    window.addEventListener('click', click, true);
    window.addEventListener('popstate', back);
    return () => {
      standing.set(drafts, guarded);
      if (guard === before) guard = null;
      stop();
      stopDrafts();
      cancel();
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener('click', click, true);
      window.removeEventListener('popstate', back);
    };
  }, [engine, drafts, wait, router]);

  if (count === null) return null;
  const typed = drafts.count();
  // Saving here is offered only for what a button saves; fields and photo uploads go by themselves.
  const savable = drafts.savable();
  const own = typed.photos + typed.words;
  // Worded as `typedTitle` does: one kind has its own word, and a mix is "changes".
  const total = count + own + typed.rows + typed.prices;
  const prices = typed.prices > 0 && total === typed.prices;
  const uploadsOnly = typed.photos > 0 && total === typed.photos;
  const thing = uploadsOnly ? 'photo' : prices ? 'price' : typed.rows > 0 && total === typed.rows ? 'row' : 'change';
  return (
    <ModalSheet title={`${total} ${thing}${total === 1 ? '' : 's'} not saved`} onClose={() => answer.current?.stay()}>
      <p className={styles.lead}>If you leave now, what is not saved yet may be lost.</p>
      {drafts.stuck.size ? <p>Some of it can no longer be saved: see “Not saved” on the page.</p> : null}
      <div className={styles.sheetActions}>
        {savable ? (
          <button
            type="button"
            className={styles.primary}
            onClick={() => {
              const current = answer.current;
              setCount(null);
              // What could not be saved says why at its row.
              void drafts.saveAll().then((all) => current?.saved(all));
            }}
          >
            {typed.prices && !typed.rows && !typed.words ? 'Save prices' : 'Save changes'}
          </button>
        ) : null}
        <button type="button" className={savable ? styles.button : styles.primary} onClick={() => answer.current?.stay()}>
          Stay
        </button>
        <button type="button" className={styles.button} onClick={() => answer.current?.leave()}>
          Leave without saving
        </button>
      </div>
    </ModalSheet>
  );
}
