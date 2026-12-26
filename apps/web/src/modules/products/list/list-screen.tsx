'use client';

/**
 * The staff product list. The server draws the first 50 rows for the address; this keeps the search,
 * chips and filters in the address, adds more rows when asked, and remembers its place while a
 * product is open. Round 4 of the redesign, sections 2.1 to 2.5 and 2.7.
 */
import { ProductLink, useProductRouter, useSaidWords } from '../nav';
import type { AdminRole } from '@argiva/domain';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { LinkPending } from '../../../components/admin/frame/waiting';
import type { ListChip, ListQuery, ListSort } from '../../../server/admin/product-list';
import type { BulkDesk } from './bulk';
import { BulkBar, type Outcome } from './bulk-bar';
import { ActiveFilters, FilterSheet, SortSheet } from './controls';
import styles from './list.module.css';
import { ownerOf } from './memory';
import { Nothing } from './nothing';
import { addressOf, CHIP_LABELS, cleanSearch, filterCount, SORT_LABELS, toQuery, type ListView } from './query';
import { ProductRows } from './rows';
import { useRows, type LoadMore, type Page } from './use-rows';
import { useSelect } from './use-select';
import { useView, type Find } from './use-view';
import { clock } from './words';

export type Counts = Partial<Record<ListChip, number>>;

export interface ListScreenProps {
  view: ListView;
  /** The sort remembered on this device when the page was drawn. */
  remembered?: ListSort | undefined;
  /** Null when the products could not be read. */
  result: Page | null;
  /** Null when they could not be counted. */
  counts: Promise<Counts | null>;
  categories: { id: string; name: string }[];
  viewer: { id: string; role: AdminRole; canEdit: boolean; canPrice: boolean };
  /** When the server drew the page: "today" for the dates, and the time shown when offline. */
  now: string;
  loadMore: LoadMore;
  find: Find;
  count: (query: ListQuery) => Promise<Counts | null>;
  /** Select mode's calls; without them there is no Select. */
  bulk?: BulkDesk | undefined;
}

const onLine = (listener: () => void) => {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
};

/** What a screen reader is told about the results of a search. */
function resultWords(total: number, q: string): string {
  if (!total) return q ? `Nothing matches “${q}”.` : 'Nothing matches.';
  const products = `${total} ${total === 1 ? 'product' : 'products'}`;
  return q ? `${products} ${total === 1 ? 'matches' : 'match'} “${q}”.` : products;
}

/** A click that opens the link somewhere else, leaving this screen as it is. */
const elsewhere = (event: MouseEvent) => event.metaKey || event.ctrlKey || event.shiftKey;

export function ListScreen(props: ListScreenProps) {
  const { view, remembered, result, counts, categories, viewer, loadMore, find, count } = props;
  const offline = !useSyncExternalStore(onLine, () => navigator.onLine, () => true);
  const asked = useView(view, remembered, offline, find);
  const { current } = asked;
  const owner = ownerOf(viewer);
  const key = `${owner} ${addressOf(view)}`;

  // Counts arrive after the rows. The ones before stay on the chips until then.
  const [counted, setCounted] = useState<{ of: Promise<Counts | null>; value: Counts | null }>();
  useEffect(() => {
    let live = true;
    const take = (value: Counts | null) => live && setCounted({ of: counts, value });
    void counts.then(take, () => take(null));
    return () => {
      live = false;
    };
  }, [counts]);

  const recount = () =>
    void count(toQuery(view))
      .then((value) => value && setCounted({ of: counts, value }))
      .catch(() => {});
  const { list, more, showMore, open, focusRow, focused, reread } = useRows(
    owner,
    addressOf(view, remembered),
    result,
    view,
    loadMore,
    recount,
  );

  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusRow === null) return;
    // Used up, so that the same place can be asked for again.
    focused();
    if (document.activeElement === document.body) root.current?.querySelectorAll<HTMLElement>('tbody a')[focusRow]?.focus();
  }, [focusRow, focused]);
  /** The place of the filter chip just removed. */
  const removed = useRef<number | null>(null);
  useEffect(() => {
    if (removed.current === null || !root.current) return;
    const next =
      root.current.querySelectorAll<HTMLElement>('[data-filter-chip]')[removed.current] ??
      root.current.querySelector<HTMLElement>('input[type="search"]');
    removed.current = null;
    next?.focus();
  });

  const needle = offline ? asked.text.trim().toLowerCase() : '';
  const rows = needle ? list.rows.filter((row) => `${row.name} ${row.code}`.toLowerCase().includes(needle)) : list.rows;

  // Said only after the person has changed what is listed, not as the screen opens.
  const [opened] = useState(key);
  const [searched, setSearched] = useState(false);
  if (!searched && (key !== opened || needle)) setSearched(true);
  const said = searched && result ? resultWords(needle ? rows.length : list.total, needle ? cleanSearch(asked.text) : view.q) : '';

  const chips = (Object.keys(CHIP_LABELS) as ListChip[]).filter(
    (chip) => (chip !== 'waiting' || viewer.canPrice) && (chip === 'all' || chip === current.chip || counted?.value?.[chip] !== 0),
  );
  const noun = view.chip === 'live' ? 'live' : view.chip === 'archived' ? 'archived' : list.total === 1 ? 'product' : 'products';
  const summary = `${result ? list.total : '–'} ${noun}`;
  const filters = filterCount(current);
  const reason = useId();
  const desk = viewer.canPrice ? props.bulk : undefined;
  const select = useSelect(desk, toQuery(view), list, offline, !result);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const saidWords = useSaidWords();
  const router = useProductRouter();
  const countFor = async (next: ListView) => {
    const all = await count(toQuery(next)).catch(() => null);
    return all ? (all[next.chip] ?? 0) : null;
  };
  const filterProps = { view: current, categories, disabled: offline, reason, countFor, onApply: (next: ListView) => asked.go(next) };
  const sortProps = { sort: current.sort, disabled: offline, reason, onSort: asked.sort };

  return (
    <div className={styles.screen} ref={root}>
      {offline ? (
        <p className={styles.band} role="status" id={reason}>
          Offline. Showing the list from {clock(new Date(props.now))}. Sort and filters need a connection.
          {needle ? ' Search filters only the loaded rows.' : ''}
        </p>
      ) : null}
      <p className="argiva-visually-hidden" role="status" data-said="">
        {said}
      </p>
      <div className={styles.top}>
        <form role="search" className={styles.find} onSubmit={(event) => void asked.enter(event)}>
          <input
            className={styles.field}
            type="search"
            aria-label="Search name or code"
            placeholder="Search name or code"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={80}
            value={asked.text}
            onChange={(event) => asked.type(event.target.value)}
          />
          {asked.spinning ? <span className={styles.spinner} data-spinner="" aria-hidden="true" /> : null}
        </form>
        <div className={styles.chipRow}>
          <div className={styles.chips} role="group" aria-label="Show">
            {chips.map((chip) => (
              <ProductLink
                key={chip}
                className={styles.chip}
                href={addressOf({ ...current, chip }, remembered)}
                replace
                scroll={false}
                aria-current={chip === current.chip ? 'true' : undefined}
                aria-disabled={offline || undefined}
                data-list-request=""
                onClick={(event) => {
                  if (offline) event.preventDefault();
                  else if (!elsewhere(event)) asked.record({ ...current, chip });
                }}
              >
                {CHIP_LABELS[chip]}
                {counted && !counted.value ? null : (
                  <>
                    {' '}
                    <span className={styles.count}>{counted?.value ? (counted.value[chip] ?? 0) : '–'}</span>
                  </>
                )}
                <LinkPending />
              </ProductLink>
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
            <SortSheet {...sortProps} trigger={`Sort: ${SORT_LABELS[current.sort]} ▾`} triggerClass={styles.button} />
          </span>
          <span className={styles.phoneOnly}>
            <SortSheet
              {...sortProps}
              trigger={`${summary} · ${SORT_LABELS[current.sort]} ▾`}
              label={`Sort. ${summary} · ${SORT_LABELS[current.sort]}`}
              triggerClass={styles.summaryButton}
            />
          </span>
          {desk ? (
            <button
              type="button"
              className={styles.button}
              // Leaving select mode needs no connection.
              aria-disabled={(offline && !select.on) || undefined}
              onClick={() => {
                if (offline && !select.on) return;
                setOutcome(null);
                select.turn();
              }}
            >
              {select.on ? 'Done' : 'Select'}
            </button>
          ) : null}
          <span className={`${styles.summary} ${styles.wideOnly}`}>{summary}</span>
        </div>
      </div>
      <ActiveFilters
        view={current}
        categories={categories}
        disabled={offline}
        reason={reason}
        onRemove={(next, place) => {
          removed.current = place;
          asked.go(next);
        }}
      />
      <p className={styles.still} role="status">
        {asked.stillLoading ? 'Still loading…' : ''}
      </p>

      {outcome ? (
        <div className={styles.band} role="status">
          <p>{saidWords(outcome.line)}</p>
          {outcome.skipped.length ? (
            <>
              <p>Not saved, and still ticked:</p>
              <ul>
                {outcome.skipped.map((line, at) => (
                  <li key={at}>{line}</li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
      {select.on && result ? (
        <div className={styles.picked}>
          <button type="button" className={`${styles.button} ${styles.phoneButton}`} onClick={() => select.all(true)}>
            Tick all shown
          </button>
          {select.offer ? (
            <p className={styles.note}>
              All {list.rows.length} shown are ticked.{' '}
              <button type="button" className={styles.link} disabled={offline || select.pending} onClick={() => void select.matching()}>
                Tick all {list.total} that match
              </button>
            </p>
          ) : null}
          {select.said ? (
            <p className={styles.note} role="status">
              {select.said}
            </p>
          ) : null}
        </div>
      ) : null}

      {!result ? (
        <div className={styles.empty} role="alert">
          <p>Could not load products.</p>
          <button type="button" className={styles.button} onClick={asked.retry}>
            Try again
          </button>
        </div>
      ) : rows.length ? (
        <ProductRows rows={rows} now={new Date(props.now)} marked={list.marked} onOpen={open} picking={select.picking(rows.map((row) => row.id))} />
      ) : (
        <Nothing
          view={needle ? { ...view, q: cleanSearch(asked.text) } : view}
          counted={counted?.of === counts ? counted.value : undefined}
          canEdit={viewer.canEdit}
          remembered={remembered}
          offline={offline}
          reason={reason}
          go={asked.go}
          record={asked.record}
        />
      )}

      {result && (list.next || list.rows.length > 50 || rows.length < list.total) && list.rows.length ? (
        <div className={styles.pager}>
          <p role="status" className={styles.note}>
            {needle || list.next || list.rows.length < list.total ? `${rows.length} of ${list.total} shown` : `All ${rows.length} shown`}
          </p>
          {list.next ? (
            <>
              <button
                type="button"
                className={styles.button}
                aria-disabled={offline || more === 'loading' || undefined}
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
      {select.on && desk ? (
        <BulkBar
          desk={desk}
          ids={select.ids}
          request={viewer.role !== 'owner'}
          offline={offline}
          unread={!result}
          pending={select.pending}
          hidden={select.hidden}
          clear={() => select.keep([])}
          onSaved={(said, saved) => {
            setOutcome(said);
            select.saved(saved);
            reread();
            router.refresh();
            recount();
          }}
          onUnsure={() => {
            reread();
            router.refresh();
            recount();
          }}
        />
      ) : null}
    </div>
  );
}
