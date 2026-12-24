/** The rows on screen: the server's first page, the pages added since, and those kept for Back. */
import { useEffect, useRef, useState } from 'react';
import type { ListQuery, ListRow } from '../../../server/admin/product-list';
import { forgetList, keepList, keptList } from './memory';
import { toQuery, type ListView } from './query';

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

const unseen = (rows: ListRow[], more: ListRow[]) => {
  const seen = new Set(rows.map((row) => row.id));
  return more.filter((row) => !seen.has(row.id));
};

/** The first rows: the server's, with those shown before a product was opened after them. */
function firstRows(key: string, result: Page | null) {
  const kept = result && keptList(key);
  // Only while there are more than one page: otherwise the server's rows are all there is.
  const later = kept && result.next ? unseen(result.rows, kept.rows.slice(result.rows.length)) : [];
  const list: Listed = {
    key,
    source: result,
    rows: [...(result?.rows ?? []), ...later],
    next: result?.next ?? null,
    total: result?.total ?? 0,
    marked: kept?.opened,
  };
  return { list, back: kept ? { loaded: kept.rows.length, scrollY: kept.scrollY } : null };
}

export function useRows(
  key: string,
  result: Page | null,
  view: ListView,
  loadMore: LoadMore,
  onBack: () => void,
) {
  const [first] = useState(() => firstRows(key, result));
  const [list, setList] = useState(first.list);
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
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
  }

  const shown = useRef(key);
  useEffect(() => {
    shown.current = key;
  }, [key]);

  // Kept rows are used once. Coming back, every page is read again: the first one too, because the
  // browser may draw the screen it remembers instead of asking the server.
  const back = useRef(first.back);
  useEffect(() => {
    forgetList();
    const from = back.current;
    back.current = null;
    if (!from) return;
    requestAnimationFrame(() => window.scrollTo(0, from.scrollY));
    onBack();
    void (async () => {
      let rows: ListRow[] = [];
      let after: string | undefined;
      let total = 0;
      do {
        const answer = await loadMore(toQuery(view, after)).catch(() => null);
        if (!answer?.ok) return;
        rows = [...rows, ...unseen(rows, answer.rows)];
        total = answer.total;
        after = answer.rows.length ? (answer.next ?? undefined) : undefined;
      } while (after && rows.length < from.loaded);
      setList((current) => (current.key === key ? { ...current, rows, next: after ?? null, total } : current));
    })();
    // Once, when the screen comes back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Where focus goes when "Show 50 more" is pressed for the last time and disappears.
  const [focusRow, setFocusRow] = useState<number | null>(null);

  const showMore = async () => {
    if (!list.next || more === 'loading') return;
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

  const open = (id: string) => keepList({ key, rows: list.rows, opened: id, scrollY: window.scrollY });

  return { list, more, showMore, open, focusRow };
}
