/**
 * What the person has asked to see: the search, chip, sort and filters. The server draws it a little
 * later, so every change is made to what was last asked for, never to what is still on screen.
 */
import { useProductRouter, useProductNav } from '../nav';
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import type { ListSort } from '../../../server/admin/product-list';
import { addressOf, cleanSearch, PATH, SORT_COOKIE, type ListView } from './query';

const SEARCH_AFTER = 250;
const SPINNER_AFTER = 400;
const STILL_AFTER = 8000;

export type Find = (
  code: string,
) => Promise<{ ok: true; found: { productId: string; pieceId: string | null; archived: boolean } | null } | { ok: false }>;

/** True once `on` has lasted this long. */
function useAfter(on: boolean, wait: number): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setDone(true), wait);
    return () => {
      clearTimeout(timer);
      setDone(false);
    };
  }, [on, wait]);
  return on && done;
}

export function useView(drawn: ListView, remembered: ListSort | undefined, offline: boolean, find: Find) {
  const router = useProductRouter();
  const practice = useProductNav() !== null;
  const [pending, startTransition] = useTransition();
  const spinning = useAfter(pending, SPINNER_AFTER);
  const stillLoading = useAfter(pending, STILL_AFTER);

  // `older` holds the addresses asked for before the latest one: their late answers change nothing.
  const [asked, setAsked] = useState({ drawn, view: drawn, older: [] as string[], text: drawn.q });
  if (asked.drawn !== drawn) {
    const address = addressOf(drawn);
    if (address === addressOf(asked.view)) setAsked({ ...asked, drawn, older: [] });
    else if (asked.older.includes(address)) setAsked({ ...asked, drawn });
    // Not something asked for here: the address was changed from outside.
    else setAsked({ drawn, view: drawn, older: [], text: drawn.q });
  }

  // The same, for timers and answers that arrive after later changes.
  const latest = useRef({ view: asked.view, text: asked.text });
  useLayoutEffect(() => {
    latest.current = { view: asked.view, text: asked.text };
  }, [asked]);

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The Enter still waiting to open a product. */
  const entering = useRef<{ text: string } | null>(null);

  // Tapping anything or going Back means the person has moved on: a late answer must not move them.
  useEffect(() => {
    const movedOn = () => void (entering.current = null);
    // The plain list was asked for from outside, so it is not a late answer to anything asked here.
    const startOver = () => setAsked((state) => ({ ...state, older: [] }));
    const clicked = (event: MouseEvent) => {
      movedOn();
      const link = (event.target as Element).closest('a');
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
      // A search still waiting to be asked for would pull the person back here.
      clearTimeout(timer.current);
      // The list's own chips ask through `record`; any other link to the list is a fresh start.
      if (!link.hasAttribute('data-list-request') && link.pathname === PATH) startOver();
    };
    const wentBack = () => {
      movedOn();
      clearTimeout(timer.current);
      startOver();
    };
    document.addEventListener('click', clicked, true);
    window.addEventListener('popstate', wentBack);
    return () => {
      movedOn();
      clearTimeout(timer.current);
      document.removeEventListener('click', clicked, true);
      window.removeEventListener('popstate', wentBack);
    };
  }, []);

  /** Notes a change whose address something else opens, such as a chip's own link. */
  const record = (next: ListView) => {
    clearTimeout(timer.current);
    entering.current = null;
    // What was typed stays as typed unless the change is to the search itself.
    const text = cleanSearch(latest.current.text) === next.q ? latest.current.text : next.q;
    const before = addressOf(latest.current.view);
    latest.current = { view: next, text };
    setAsked((state) => ({ ...state, view: next, older: [...state.older, before], text }));
  };

  const go = (next: ListView, address = addressOf(next, remembered)) => {
    record(next);
    startTransition(() => router.replace(address, { scroll: false }));
  };

  /** What is asked for now, with what is typed now. */
  const now = (): ListView => ({ ...latest.current.view, q: cleanSearch(latest.current.text) });

  const type = (text: string) => {
    latest.current = { ...latest.current, text };
    setAsked((state) => ({ ...state, text }));
    clearTimeout(timer.current);
    entering.current = null;
    // Offline, what is typed only narrows the rows already here.
    if (!offline) timer.current = setTimeout(() => go(now()), SEARCH_AFTER);
  };

  // Search for what was typed while there was no connection, once there is one.
  const wasOffline = useRef(offline);
  useEffect(() => {
    if (offline) clearTimeout(timer.current);
    else if (wasOffline.current && now().q !== latest.current.view.q) go(now());
    wasOffline.current = offline;
    // Only when the connection changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline]);

  const enter = async (event: FormEvent) => {
    event.preventDefault();
    const text = latest.current.text;
    // A second Enter for the same text must not open the product twice.
    if (offline || entering.current?.text === text) return;
    const next = now();
    go(next);
    if (!next.q) return;
    const turn = { text };
    entering.current = turn;
    // A scanner types a code and Enter, so an exact one opens the product at once.
    const answer = await find(next.q).catch(() => null);
    if (entering.current !== turn) return;
    if (!answer?.ok || !answer.found || answer.found.archived) {
      entering.current = null;
      return;
    }
    const { productId, pieceId } = answer.found;
    router.push(`/admin/products/${productId}${pieceId ? `?piece=${pieceId}` : ''}`);
  };

  const sort = (value: ListSort) => {
    // Practice's sort is not the real list's.
    if (!practice) document.cookie = `${SORT_COOKIE}=${value}; path=/admin; max-age=31536000; samesite=lax`;
    const next = { ...now(), sort: value };
    // The new sort is now the remembered one.
    go(next, addressOf(next));
  };

  return {
    current: { ...asked.view, q: cleanSearch(asked.text) } satisfies ListView,
    text: asked.text,
    spinning,
    stillLoading,
    type,
    enter,
    sort,
    go,
    record,
    retry: () => startTransition(() => router.refresh()),
  };
}
