/** The rows on screen: the server's first page, the pages added since, and those kept for Back. */
import { useEffect, useRef, useState } from 'react';
import type { ListQuery, ListRow } from '../../../server/admin/product-list';
import { forgetList, keepList, keptList, markSeen, seenBefore } from './memory';
import { addressOf, toQuery, type ListView } from './query';

export type Page = { rows: ListRow[]; next: string | null; total: number };
export type LoadMore = (query: ListQuery) => Promise<({ ok: true } & Page) | { ok: false }>;

interface Listed {
  key: string;
  /** The server's rows these were made from. */
  source: Page | null;
  rows: ListRow[];
  next: string | null;
  total: number;
  marked: string | undefined;
}

const sameOrder = (one: ListRow[], other: ListRow[]) =>
  one.length === other.length && one.every((row, at) => row.id === other[at]!.id);

const unseen = (rows: ListRow[], more: ListRow[]) => {
  const seen = new Set(rows.map((row) => row.id));
  return more.filter((row) => !seen.has(row.id));
};

/**
 * The first rows: the server's, with those shown before a product was opened after them. `back` is
 * set when the person is returning, kept rows or not: the browser may then draw the screen it
 * remembers instead of asking the server, so the rows are read again.
 */
function firstRows(owner: string, view: string, result: Page | null) {
  const kept = result && keptList(owner, view);
  // Only while there are more than one page: otherwise the server's rows are all there is.
  const later = kept && result.next ? unseen(result.rows, kept.rows.slice(result.rows.length)) : [];
  const list: Listed = {
    key: `${owner} ${view}`,
    source: result,
    rows: [...(result?.rows ?? []), ...later],
    // The next page starts after the last row on screen.
    next: later.length ? kept!.next : (result?.next ?? null),
    total: result?.total ?? 0,
    marked: kept?.opened,
  };
  const back = result && (kept || seenBefore()) ? { loaded: kept?.rows.length ?? 0, scrollY: kept?.scrollY } : null;
  return { list, back };
}

export function useRows(
  owner: string,
  address: string,
  result: Page | null,
  view: ListView,
  loadMore: LoadMore,
  onBack: () => void,
) {
  // The address as this device would write it; `key` is the same list however it is written.
  const key = `${owner} ${addressOf(view)}`;
  const [first] = useState(() => firstRows(owner, addressOf(view), result));
  const [list, setList] = useState(first.list);
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  // How many rows to read again from the top; the number of the latest such reading.
  const [stale, setStale] = useState<{ loaded: number } | null>(null);
  const reads = useRef(0);
  /** The list whose pages are being read again; "Show 50 more" waits for that. */
  const [reading, setReading] = useState(first.back ? key : null);
  if (list.source !== result || list.key !== key) {
    // New rows from the server. For the same address, the pages added since stay after them.
    const added = list.key === key && result ? unseen(result.rows, list.rows.slice(list.source?.rows.length ?? 0)) : [];
    setList({
      key,
      source: result,
      rows: [...(result?.rows ?? []), ...added],
      next: added.length ? list.next : (result?.next ?? null),
      total: result?.total ?? 0,
      marked: list.key === key ? list.marked : undefined,
    });
    setMore('idle');
    // A first page in another order may have pushed a row past its end, into neither part.
    if (added.length && !sameOrder(list.source?.rows ?? [], result!.rows)) {
      setStale({ loaded: list.rows.length });
      setReading(key);
    }
  }

  useEffect(() => {
    markSeen();
  }, [result, key]);

  const shown = useRef(key);
  useEffect(() => {
    shown.current = key;
  }, [key]);

  const readPages = async (loaded: number) => {
    const mine = ++reads.current;
    let rows: ListRow[] = [];
    let after: string | undefined;
    let total = 0;
    do {
      const answer = await loadMore(toQuery(view, after)).catch(() => null);
      // A later reading has taken over.
      if (mine !== reads.current) return;
      // What is on screen stays, and stays usable.
      if (!answer?.ok) return setReading(null);
      rows = [...rows, ...unseen(rows, answer.rows)];
      total = answer.total;
      after = answer.rows.length ? (answer.next ?? undefined) : undefined;
    } while (after && rows.length < loaded);
    setList((current) => (current.key === key ? { ...current, rows, next: after ?? null, total } : current));
    setReading(null);
  };

  // Kept rows are used once. Coming back, every page is read again, the first one too.
  const back = useRef(first.back);
  useEffect(() => {
    forgetList();
    const from = back.current;
    back.current = null;
    if (!from) return;
    const { scrollY } = from;
    if (scrollY !== undefined) requestAnimationFrame(() => window.scrollTo(0, scrollY));
    onBack();
    void readPages(from.loaded);
    // Once, when the screen comes back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // State is set only after the server answers, which the lint rule cannot see.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stale) void readPages(stale.loaded);
    // Once for each first page that arrived in another order.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale]);

  // Where focus goes when "Show 50 more" is pressed for the last time and disappears.
  const [focusRow, setFocusRow] = useState<number | null>(null);

  const showMore = async () => {
    if (!list.next || more === 'loading' || reading === key) return;
    const asked = key;
    const before = list.rows.length;
    setMore('loading');
    const answer = await loadMore(toQuery(view, list.next)).catch(() => null);
    // An answer for an earlier search is nothing to do with this one.
    if (shown.current !== asked) return;
    setMore(answer?.ok ? 'idle' : 'failed');
    if (!answer?.ok) return;
    setList((current) => ({
      ...current,
      rows: [...current.rows, ...unseen(current.rows, answer.rows)],
      next: answer.next,
      total: answer.total,
    }));
    if (!answer.next) setFocusRow(before);
  };

  const open = (id: string) =>
    keepList({ owner, address, view: addressOf(view), rows: list.rows, next: list.next, opened: id, scrollY: window.scrollY });

  /** Reads again every page added after the first, which new first rows would otherwise leave as they were. */
  const reread = () => {
    if (list.rows.length <= (list.source?.rows.length ?? 0)) return;
    setStale({ loaded: list.rows.length });
    setReading(key);
  };

  return {
    reread,
    list,
    more: reading === key ? ('loading' as const) : more,
    showMore,
    open,
    focusRow,
    focused: () => setFocusRow(null),
  };
}
