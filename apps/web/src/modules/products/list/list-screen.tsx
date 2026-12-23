'use client';

/**
 * The staff product list. The server draws the first 50 rows for the address; this keeps the search,
 * chips and filters in the address, adds more rows when asked, and remembers its place while a
 * product is open. Round 4 of the redesign, sections 2.1 to 2.5 and 2.7.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type FormEvent } from 'react';
import { LinkPending } from '../../../components/admin/frame/waiting';
import type { ListChip, ListQuery, ListRow, ListSort } from '../../../server/admin/product-list';
import { ActiveFilters, FilterSheet, SortSheet } from './controls';
import styles from './list.module.css';
import { keepList, keptList } from './memory';
import {
  addressOf,
  CHIP_LABELS,
  cleanSearch,
  filterCount,
  SORT_COOKIE,
  SORT_LABELS,
  toQuery,
  withoutFilters,
  type ListView,
} from './query';
import { ProductRows } from './rows';
import { clock } from './words';

export type Counts = Partial<Record<ListChip, number>>;
type Page = { rows: ListRow[]; next: string | null; total: number };
type Answer<T> = ({ ok: true } & T) | { ok: false };

export interface ListScreenProps {
  view: ListView;
  /** The sort remembered on this device when the page was drawn. */
  remembered?: ListSort | undefined;
  /** Null when the products could not be read. */
  result: Page | null;
  /** Null when they could not be counted. */
  counts: Promise<Counts | null>;
  categories: { id: string; name: string }[];
  viewer: { id: string; canEdit: boolean; canPrice: boolean };
  /** When the server drew the page: "today" for the dates, and the time shown when offline. */
  now: string;
  loadMore: (query: ListQuery) => Promise<Answer<Page>>;
  find: (code: string) => Promise<Answer<{ found: { productId: string; pieceId: string | null; archived: boolean } | null }>>;
  count: (query: ListQuery) => Promise<Counts | null>;
}

const SEARCH_AFTER = 250;
const SPINNER_AFTER = 400;
const STILL_AFTER = 8000;
/** A whole product or piece code, such as ANK-0012 or ANK-0012-3. */
const CODE = /^[a-z]{2,5}(-\d{1,6}){1,2}$/i;

const onLine = (listener: () => void) => {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
};

const remember = (sort: ListSort) => {
  document.cookie = `${SORT_COOKIE}=${sort}; path=/admin; max-age=31536000; samesite=lax`;
};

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

interface Listed {
  key: string;
  /** The server's rows these were made from. */
  source: Page | null;
  rows: ListRow[];
  next: string | null;
  total: number;
  marked: string | undefined;
  /** These rows were kept from before a product was opened. */
  restored: boolean;
}

/** The first rows: the server's, or the ones shown before a product was opened. */
function firstRows(key: string, result: Page | null): Listed {
  const kept = result && keptList(key);
  if (!kept) {
    return { key, source: result, rows: result?.rows ?? [], next: result?.next ?? null, total: result?.total ?? 0, marked: undefined, restored: false };
  }
  const fresh = new Map(result.rows.map((row) => [row.id, row]));
  return {
    key,
    source: result,
    rows: kept.rows.map((row) => fresh.get(row.id) ?? row),
    next: kept.next,
    total: result.total,
    marked: kept.opened,
    restored: true,
  };
}

const unseen = (rows: ListRow[], more: ListRow[]) => {
  const seen = new Set(rows.map((row) => row.id));
  return more.filter((row) => !seen.has(row.id));
};

export function ListScreen(props: ListScreenProps) {
  const { view, remembered, result, counts, categories, viewer, loadMore, find, count } = props;
  const router = useRouter();
  const key = `${viewer.id} ${addressOf(view)}`;
  const offline = !useSyncExternalStore(onLine, () => navigator.onLine, () => true);
  const [pending, startTransition] = useTransition();
  const spinning = useAfter(pending, SPINNER_AFTER);
  const stillLoading = useAfter(pending, STILL_AFTER);

  // What is typed, and what was last asked for, so that an answer for it does not overwrite newer typing.
  const [box, setBox] = useState({ text: view.q, sent: view.q, seen: view.q });
  if (view.q !== box.seen) setBox({ text: view.q === box.sent ? box.text : view.q, sent: view.q, seen: view.q });
  const typed = useRef(view.q);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const [list, setList] = useState(() => firstRows(key, result));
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
      restored: false,
    });
    setMore('idle');
  }

  // The rows kept from before may have changed meanwhile: read their pages again, in place.
  const refresh = useRef(list.restored ? { key, after: result?.next ?? null, left: list.rows.length - (result?.rows.length ?? 0) } : null);
  useEffect(() => {
    const from = refresh.current;
    refresh.current = null;
    if (!from) return;
    const top = keptList(from.key)?.scrollY ?? 0;
    const frame = requestAnimationFrame(() => window.scrollTo(0, top));
    void (async () => {
      let { after, left } = from;
      while (after && left > 0) {
        const answer = await loadMore(toQuery(view, after)).catch(() => null);
        if (!answer?.ok || !answer.rows.length) return;
        const fresh = new Map(answer.rows.map((row) => [row.id, row]));
        setList((current) => (current.key === from.key ? { ...current, rows: current.rows.map((row) => fresh.get(row.id) ?? row) } : current));
        after = answer.next;
        left -= answer.rows.length;
      }
    })();
    return () => cancelAnimationFrame(frame);
    // Once, when the screen comes back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Counts arrive after the rows. The ones before stay on screen until then.
  const [counted, setCounted] = useState<Counts | null>();
  useEffect(() => {
    let live = true;
    void counts.then(
      (value) => live && setCounted(value),
      () => live && setCounted(null),
    );
    return () => {
      live = false;
    };
  }, [counts]);

  const go = (next: ListView) => {
    clearTimeout(timer.current);
    setBox((current) => ({ ...current, sent: next.q }));
    startTransition(() => router.replace(addressOf(next, remembered), { scroll: false }));
  };
  const shownView: ListView = { ...view, q: cleanSearch(box.text) };

  const type = (text: string) => {
    typed.current = text;
    setBox((current) => ({ ...current, text }));
    clearTimeout(timer.current);
    // Offline, what is typed only narrows the rows already here.
    if (offline) return;
    timer.current = setTimeout(() => go({ ...view, q: cleanSearch(text) }), SEARCH_AFTER);
  };

  const enter = async (event: FormEvent) => {
    event.preventDefault();
    if (offline) return;
    const asked = typed.current;
    const q = cleanSearch(asked);
    go({ ...view, q });
    if (!q) return;
    // A scanner types a code and Enter, so an exact one opens the product at once.
    const answer = await find(q).catch(() => null);
    if (typed.current !== asked || !answer?.ok || !answer.found || answer.found.archived) return;
    const { productId, pieceId } = answer.found;
    router.push(`/admin/products/${productId}${pieceId ? `?piece=${pieceId}` : ''}`);
  };

  const showMore = async () => {
    if (!list.next || more === 'loading') return;
    const asked = key;
    setMore('loading');
    const answer = await loadMore(toQuery(view, list.next)).catch(() => null);
    setList((current) =>
      current.key === asked && answer?.ok
        ? { ...current, rows: [...current.rows, ...unseen(current.rows, answer.rows)], next: answer.next, total: answer.total }
        : current,
    );
    setMore(answer?.ok ? 'idle' : 'failed');
  };

  const sort = (value: ListSort) => {
    remember(value);
    clearTimeout(timer.current);
    startTransition(() => router.replace(addressOf({ ...shownView, sort: value }), { scroll: false }));
  };

  const open = (id: string) =>
    keepList({ key, rows: list.rows, next: list.next, total: list.total, opened: id, scrollY: window.scrollY });

  const needle = box.text.trim().toLowerCase();
  const rows = offline && needle ? list.rows.filter((row) => `${row.name} ${row.code}`.toLowerCase().includes(needle)) : list.rows;

  const chips = (Object.keys(CHIP_LABELS) as ListChip[]).filter(
    (chip) => (chip !== 'waiting' || viewer.canPrice) && (chip === 'all' || chip === view.chip || counted?.[chip] !== 0),
  );
  const noun = view.chip === 'live' ? 'live' : view.chip === 'archived' ? 'archived' : list.total === 1 ? 'product' : 'products';
  const summary = `${result ? list.total : '–'} ${noun}`;
  const filters = filterCount(view);
  const countFor = async (next: ListView) => {
    const all = await count(toQuery(next)).catch(() => null);
    return all ? (all[next.chip] ?? 0) : null;
  };
  const filterProps = { view, categories, disabled: offline, countFor, onApply: go };

  return (
    <div className={styles.screen}>
      {offline ? (
        <p className={styles.band} role="status">
          Offline. Showing the list from {clock(new Date(props.now))}.{needle ? ' Search filters only the loaded rows.' : ''}
        </p>
      ) : null}
      <div className={styles.top}>
        <form role="search" className={styles.find} onSubmit={(event) => void enter(event)}>
          <input
            className={styles.field}
            type="search"
            aria-label="Search name or code"
            placeholder="Search name or code"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={80}
            value={box.text}
            onChange={(event) => type(event.target.value)}
          />
          {spinning ? <span className={styles.spinner} aria-hidden="true" /> : null}
        </form>
        <div className={styles.chipRow}>
          <div className={styles.chips} role="group" aria-label="Show">
            {chips.map((chip) => (
              <Link
                key={chip}
                className={styles.chip}
                href={addressOf({ ...shownView, chip }, remembered)}
                replace
                scroll={false}
                aria-current={chip === view.chip ? 'true' : undefined}
                aria-disabled={offline || undefined}
                onClick={(event) => {
                  if (offline) event.preventDefault();
                  else clearTimeout(timer.current);
                }}
              >
                {CHIP_LABELS[chip]}
                {counted === null ? null : <> <span className={styles.count}>{counted ? (counted[chip] ?? 0) : '–'}</span></>}
                <LinkPending />
              </Link>
            ))}
            <span className={styles.phoneOnly}>
              <FilterSheet {...filterProps} trigger={`More${filters ? ` (${filters})` : ''} ▾`} triggerClass={styles.chip} />
            </span>
          </div>
        </div>
        <div className={styles.tools}>
          <span className={styles.wideOnly}>
            <FilterSheet {...filterProps} trigger={`Filters${filters ? ` (${filters})` : ''}`} triggerClass={styles.button} />
          </span>
          <span className={styles.wideOnly}>
            <SortSheet sort={view.sort} trigger={`Sort: ${SORT_LABELS[view.sort]} ▾`} triggerClass={styles.button} onSort={sort} />
          </span>
          <span className={styles.phoneOnly}>
            <SortSheet
              sort={view.sort}
              trigger={`${summary} · ${SORT_LABELS[view.sort]} ▾`}
              label={`Sort. ${summary} · ${SORT_LABELS[view.sort]}`}
              triggerClass={styles.summaryButton}
              onSort={sort}
            />
          </span>
          <span className={`${styles.summary} ${styles.wideOnly}`}>{summary}</span>
        </div>
      </div>
      <ActiveFilters view={view} categories={categories} disabled={offline} onChange={go} />
      <p className={styles.still} role="status">
        {stillLoading ? 'Still loading…' : ''}
      </p>

      {!result ? (
        <div className={styles.empty} role="alert">
          <p>Could not load products.</p>
          <button type="button" className={styles.button} onClick={() => startTransition(() => router.refresh())}>
            Try again
          </button>
        </div>
      ) : rows.length ? (
        <ProductRows rows={rows} now={new Date(props.now)} marked={list.marked} onOpen={open} />
      ) : (
        <Nothing view={view} counted={counted} canEdit={viewer.canEdit} remembered={remembered} go={go} />
      )}

      {result && (list.next || list.rows.length > 50 || rows.length < list.total) && list.rows.length ? (
        <div className={styles.pager}>
          <p role="status" className={styles.note}>
            {list.next || list.rows.length < list.total ? `${list.rows.length} of ${list.total} shown` : `All ${list.rows.length} shown`}
          </p>
          {list.next ? (
            <>
              <button type="button" className={styles.button} aria-disabled={offline || more === 'loading' || undefined}
                onClick={() => !offline && void showMore()}
              >
                Show 50 more
              </button>
              {offline ? <p className={styles.note}>Needs a connection</p> : null}
              {more === 'loading' ? <p className={styles.note}>Loading…</p> : null}
              {more === 'failed' ? (
                <p className={styles.problem} role="alert">
                  Could not load more.{' '}
                  <button type="button" className={styles.link} onClick={() => void showMore()}>
                    Try again
                  </button>
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Why there is nothing, and the way on. */
function Nothing({
  view,
  counted,
  canEdit,
  remembered,
  go,
}: {
  view: ListView;
  counted: Counts | null | undefined;
  canEdit: boolean;
  remembered: ListSort | undefined;
  go: (view: ListView) => void;
}) {
  const { q, chip } = view;
  const filtered = filterCount(view) > 0;
  const clear = { ...withoutFilters(view), q: '', chip: 'all' as const };
  if (q) {
    const code = CODE.test(q);
    const archived = chip === 'archived' ? 0 : (counted?.archived ?? 0);
    // With no counts to ask, the plain list being empty still means no product has this code.
    const nobody = code && !filtered && (counted === null ? chip === 'all' : counted !== undefined && !counted.all && !counted.archived);
    return (
      <div className={styles.empty}>
        <p>{nobody ? `No product with code ${q.toUpperCase()}.` : `Nothing matches “${q}”.`}</p>
        {archived ? (
          <p>
            {archived} archived {archived === 1 ? 'product matches.' : 'products match.'}{' '}
            <Link className={styles.link} href={addressOf({ ...view, chip: 'archived' }, remembered)} replace scroll={false}>
              {archived === 1 ? 'Show it.' : 'Show them.'}
            </Link>
          </p>
        ) : null}
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={() => go({ ...view, q: '' })}>
            Clear search
          </button>
          {nobody && canEdit ? (
            <Link className={styles.primary} href={`/admin/products/new?code=${encodeURIComponent(q.toUpperCase())}`}>
              Add it
              <LinkPending />
            </Link>
          ) : null}
        </div>
      </div>
    );
  }
  if (filtered || chip !== 'all') {
    return (
      <div className={styles.empty}>
        <p>Nothing matches.</p>
        <button type="button" className={styles.button} onClick={() => go(clear)}>
          Clear filters
        </button>
      </div>
    );
  }
  return (
    <div className={styles.empty}>
      <p>No products yet.</p>
      {canEdit ? (
        <Link className={styles.primary} href="/admin/products/new">
          Add product
          <LinkPending />
        </Link>
      ) : null}
    </div>
  );
}
