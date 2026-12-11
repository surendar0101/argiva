'use client';

import { formatInr } from '@argiva/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { collectionShortName } from '../../lib/collection-copy';
import { forgetSearches, readRecentSearches, rememberSearch } from '../../lib/recent-searches';
import type { SearchSuggestions } from '../../lib/search-suggestions';
import { NothingFound } from './search-help';
import styles from './search-panel.module.css';

export interface SearchPanelProps {
  /** The owner's suggested words. */
  suggested: readonly string[];
  /** Every collection, offered when nothing is found. */
  collections: readonly { slug: string; name: string }[];
  whatsappNumber: string | null | undefined;
  onClose: () => void;
}

const WAIT_MS = 200;
const MIN_LENGTH = 2;
const MAX_LENGTH = 60;
const SHOWN_RECENT = 5;

const searchHref = (words: string) => `/search?q=${encodeURIComponent(words)}`;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

type Answer = { term: string } & ({ failed: false; found: SearchSuggestions } | { failed: true });

/** What a screen reader hears once an answer is in. */
function summary(answer: Answer | null): string {
  if (!answer) return '';
  if (answer.failed) return 'Search isn’t working right now.';
  const { products, collections } = answer.found;
  const parts = [products.length ? count(products.length, 'piece') : '', collections.length ? count(collections.length, 'collection') : ''].filter(Boolean);
  return parts.length ? `${parts.join(' and ')} found for “${answer.term}”.` : `Nothing found for “${answer.term}”.`;
}

function Words({ id, title, words, onChoose }: { id: string; title: string; words: readonly string[]; onChoose: (word: string) => void }) {
  return (
    <>
      <h3 id={id} className={styles.label}>
        {title}
      </h3>
      <ul className={styles.words} aria-labelledby={id}>
        {words.map((word) => (
          <li key={word}>
            <Link href={searchHref(word)} className={styles.word} onClick={() => onChoose(word)} data-result="">
              {word}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * The search box over the page: a full screen on a phone, a panel from the top on a computer.
 * Results appear as the shopper types; without any typing it offers recent and suggested words.
 */
export function SearchPanel({ suggested, collections, whatsappNumber, onClose }: SearchPanelProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [recent, setRecent] = useState(readRecentSearches);
  const term = query.trim();
  const asking = term.length >= MIN_LENGTH;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    inputRef.current?.focus();
    // The phone's keyboard covers the bottom of the page without shrinking it, so the panel takes
    // the height of what is still visible.
    const viewport = window.visualViewport;
    const fit = () => {
      if (!viewport) return;
      dialog.style.setProperty('--panel-height', `${viewport.height}px`);
      dialog.style.setProperty('--panel-top', `${viewport.offsetTop}px`);
    };
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      if (dialog.open) dialog.close();
    };
  }, []);

  // Asks a little after the typing stops. A new word drops the request for the earlier one.
  useEffect(() => {
    if (!asking) return;
    const controller = new AbortController();
    const ask = async () => {
      try {
        const response = await fetch(`/search-suggestions?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (!response.ok) throw new Error('search unavailable');
        const found = (await response.json()) as SearchSuggestions;
        if (!controller.signal.aborted) setAnswer({ term, failed: false, found });
      } catch {
        if (!controller.signal.aborted) setAnswer({ term, failed: true });
      }
    };
    const timer = window.setTimeout(() => void ask(), WAIT_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [term, asking]);

  /** A search that was submitted or led to a click is the only kind remembered. */
  function chose(words: string) {
    rememberSearch(words);
    onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!term) return;
    router.push(searchHref(term));
    chose(term);
  }

  /** The arrows walk from the box through every link below it and back; Enter on a link follows it. */
  function walk(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const links = [...(dialogRef.current?.querySelectorAll<HTMLElement>('[data-result]') ?? [])];
    const at = links.indexOf(document.activeElement as HTMLElement);
    if (at === -1 && (document.activeElement !== inputRef.current || event.key === 'ArrowUp')) return;
    event.preventDefault();
    const next = event.key === 'ArrowDown' ? Math.min(at + 1, links.length - 1) : at - 1;
    (next < 0 ? inputRef.current : links[next])?.focus();
  }

  const found = answer && !answer.failed ? answer.found : null;
  const empty = found !== null && found.products.length === 0 && found.collections.length === 0;
  const noProducts = found !== null && found.products.length === 0;

  return (
    // The click handler only serves pointer users on the backdrop; Escape and Close serve keyboards.
    <dialog
      ref={dialogRef}
      className={styles.panel}
      aria-labelledby={`${id}-title`}
      onKeyDown={walk}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // The browser may close a dialog by itself (a second Escape); the header must hear of it.
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.inside}>
        <div className={styles.top}>
          <h2 id={`${id}-title`} className="argiva-visually-hidden">
            Search
          </h2>
          <form className={styles.form} role="search" action="/search" method="get" onSubmit={submit}>
            <input
              ref={inputRef}
              className={styles.box}
              name="q"
              type="search"
              enterKeyHint="search"
              aria-label="Search products"
              placeholder="Search silver"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={MAX_LENGTH}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                // An answer to an earlier word must not show again when the box is filled anew.
                if (event.target.value.trim().length < MIN_LENGTH) setAnswer(null);
              }}
            />
          </form>
          <button type="button" className={styles.close} aria-label="Close search" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="argiva-visually-hidden" role="status">
          {asking ? summary(answer) : ''}
        </p>
        <div className={styles.body}>
          {!asking ? (
            <>
              {recent.length > 0 ? (
                <div>
                  <Words id={`${id}-recent`} title="Recent searches" words={recent.slice(0, SHOWN_RECENT)} onChoose={chose} />
                  <button
                    type="button"
                    className={styles.clear}
                    aria-label="Clear recent searches"
                    onClick={() => {
                      forgetSearches();
                      setRecent([]);
                      inputRef.current?.focus();
                    }}
                  >
                    Clear
                  </button>
                </div>
              ) : null}
              <div>
                <Words id={`${id}-suggested`} title="Try searching for" words={suggested} onChoose={chose} />
              </div>
            </>
          ) : answer?.failed ? (
            <div>
              <p className={styles.message}>Search isn’t working right now.</p>
              <Link href={searchHref(term)} className={styles.all} onClick={() => chose(term)} data-result="">
                Try the search page
              </Link>
            </div>
          ) : found === null || answer === null ? (
            <p className={styles.message}>Searching…</p>
          ) : empty ? (
            <NothingFound query={answer.term} collections={collections} whatsappNumber={whatsappNumber} onChoose={() => chose(answer.term)} />
          ) : (
            <>
              {noProducts ? null : (
                <ul className={styles.hits} aria-label="Pieces">
                  {found.products.map((product) => (
                    <li key={product.slug}>
                      <Link href={`/products/${product.slug}`} className={styles.hit} onClick={() => chose(answer.term)} data-result="">
                        <span className={styles.thumb} data-sample={product.sample ? '' : undefined}>
                          {/* The photo's own small stored size; no image service is used. */}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {product.thumb ? <img src={product.thumb} alt="" width={64} height={64} /> : null}
                        </span>
                        <span className={styles.name}>{product.name}</span>
                        <span className={styles.price}>
                          {product.price ? `${product.price.from ? 'From ' : ''}${formatInr(product.price.paise)}` : 'Price unavailable'}
                          {product.sample ? <span className={styles.sample}>Sample</span> : null}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {found.collections.length > 0 ? (
                <div>
                  <h3 id={`${id}-collections`} className={styles.label}>
                    Collections
                  </h3>
                  <ul className={styles.words} aria-labelledby={`${id}-collections`}>
                    {found.collections.map((collection) => (
                      <li key={collection.slug}>
                        <Link href={`/collections/${collection.slug}`} className={styles.word} onClick={() => chose(answer.term)} data-result="">
                          {collectionShortName(collection.name)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {noProducts ? null : (
                <Link href={searchHref(answer.term)} className={styles.all} onClick={() => chose(answer.term)} data-result="">
                  See all results
                </Link>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
