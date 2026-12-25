'use client';

/**
 * A preview's own page: the band, and the shop's product page in a frame under it. The page inside is
 * never read here; this asks only how the product stands, when the person comes back or uses a tool.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useHydrated } from '../../../components/admin/use-hydrated';
import { MESSAGES } from '../../../lib/refusal-messages';
import { clock } from '../list/words';
import page from '../page/page.module.css';
import { Band, ClosePreview, type Size, type View } from './band';
import { bandMessage, REFRESH, SAY, type CheckAnswer, type Facts } from './facts';
import styles from './preview.module.css';
import { LinkPending } from '../../../components/admin/frame/waiting';

const SIZE_KEY = 'argiva.preview.size';
const SLOW_MS = 8000;
const SAID_MS = 4000;

export interface PreviewScreenProps {
  first: Facts;
  initial: { view: View; waiting: boolean };
  frameSrc: (view: View, waiting: boolean) => string;
  /** How the product stands now. It throws when that cannot be asked. */
  check: () => Promise<CheckAnswer>;
  /** Where Close preview goes when the browser will not close the tab. */
  productHref: string;
  practice?: boolean;
}

function connection(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}
const unchanging = () => () => {};
const keptSize = () => sessionStorage.getItem(SIZE_KEY);

export function PreviewScreen({ first, initial, frameSrc, check, productHref, practice = false }: PreviewScreenProps) {
  const hydrated = useHydrated();
  const online = useSyncExternalStore(connection, () => navigator.onLine, () => true);
  const kept = useSyncExternalStore(unchanging, keptSize, () => null);
  const [chosenSize, setChosenSize] = useState<Size | null>(null);
  const size = chosenSize ?? (kept === 'phone' ? 'phone' : 'computer');
  const [view, setView] = useState(initial.view);
  const [waiting, setWaiting] = useState(initial.waiting);
  const [facts, setFacts] = useState(first);
  const [stopped, setStopped] = useState<Exclude<CheckAnswer['status'], 'ok'> | null>(null);
  const [readAt, setReadAt] = useState(() => new Date());
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState('');
  const [loaded, setLoaded] = useState('');
  const [slow, setSlow] = useState('');
  const frame = useRef<HTMLIFrameElement | null>(null);
  const factsNow = useRef(first);
  const asked = useRef(0);

  const on = waiting && facts.hasWaiting;
  const src = frameSrc(view, on);
  const loading = hydrated && loaded !== src;

  /** `back`: the person returned, so the page in the frame is read again and the time is said. */
  const look = useCallback(
    async (back: boolean) => {
      const mine = (asked.current += 1);
      let answer: CheckAnswer;
      try {
        answer = await check();
      } catch {
        if (mine === asked.current) setFailed(true);
        return;
      }
      if (mine !== asked.current) return;
      setFailed(false);
      if (answer.status !== 'ok') return setStopped(answer.status);
      setStopped(null);
      const gone = factsNow.current.hasWaiting && !answer.facts.hasWaiting;
      factsNow.current = answer.facts;
      setFacts(answer.facts);
      const now = new Date();
      setReadAt(now);
      if (gone) setWaiting(false);
      // Approved, sent back or out of date: the server does not say which, and a request may remain.
      setNote(gone ? 'Showing approved prices now.' : back ? `Updated ${clock(now)}.` : '');
      if (back) frame.current?.contentWindow?.postMessage({ type: REFRESH }, window.location.origin);
    },
    [check],
  );

  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === 'visible') void look(true);
    };
    const back = () => void look(true);
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', back);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('online', back);
    };
  }, [look]);

  // Signing in happens in another tab or window; there is no frame here to take the focus from.
  useEffect(() => {
    if (stopped !== 'signed_out') return;
    const back = () => void look(true);
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [stopped, look]);

  useEffect(() => {
    let timer: number | undefined;
    const heard = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; message?: unknown } | null;
      if (event.source !== frame.current?.contentWindow || event.origin !== window.location.origin) return;
      if (data?.type !== SAY || typeof data.message !== 'string') return;
      window.clearTimeout(timer);
      setSaid(data.message);
      timer = window.setTimeout(() => setSaid(''), SAID_MS);
    };
    window.addEventListener('message', heard);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('message', heard);
    };
  }, []);

  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setSlow(src), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, [loading, src]);

  /** A frame that finished loading before this script ran says nothing more. */
  const found = useCallback(
    (element: HTMLIFrameElement | null) => {
      frame.current = element;
      const inside = element?.contentDocument;
      if (inside?.readyState === 'complete' && inside.URL !== 'about:blank') setLoaded(src);
    },
    [src],
  );

  const status = said ? (
    said
  ) : !online ? (
    `Offline. This is from ${clock(readAt)}.`
  ) : failed ? (
    <>
      Could not load the preview.{' '}
      <button type="button" className={page.link} onClick={() => void look(true)}>
        Try again
      </button>
    </>
  ) : (
    [note, facts.samplesLeftOut ? 'Sample photos are not shown to customers.' : ''].filter(Boolean).join(' ')
  );

  return (
    <main className={styles.screen}>
      <Band
        message={stopped ? null : bandMessage(facts, { waiting: on, practice })}
        closeHref={productHref}
        status={stopped ? null : status}
        tools={
          stopped
            ? null
            : {
                view,
                setView: (next) => {
                  setView(next);
                  void look(false);
                },
                size,
                setSize: (next) => {
                  sessionStorage.setItem(SIZE_KEY, next);
                  setChosenSize(next);
                },
                waiting: facts.hasWaiting ? on : null,
                setWaiting: (next) => {
                  setWaiting(next);
                  void look(false);
                },
                offline: !online,
              }
        }
      />
      {stopped === null ? (
        <div className={styles.stage}>
          {/* No new windows, forms or leaving this page. The scripts and this site's signed-in photos need both. */}
          <iframe
            key={src}
            ref={found}
            src={src}
            title="The shop page in this preview"
            className={styles.frame}
            data-size={size}
            sandbox="allow-scripts allow-same-origin"
            onLoad={() => setLoaded(src)}
          />
          {loading ? (
            <div className={styles.loading} data-testid="preview-loading">
              <span />
              <span />
              <span />
              {slow === src ? <p>Still loading…</p> : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className={styles.cleared} role="alert">
          {stopped === 'signed_out' ? (
            <p>
              You are signed out.{' '}
              <a href="/admin/sign-in" target="_blank" rel="noopener">
                Sign in
              </a>{' '}
              to see this preview.
            </p>
          ) : stopped === 'forbidden' ? (
            <>
              <p>{MESSAGES.forbidden}</p>
              <Link className={page.button} href="/admin">
                Back to Today<LinkPending />
              </Link>
            </>
          ) : (
            <>
              <p>This product can’t be found.</p>
              <ClosePreview href="/admin/products" />
            </>
          )}
        </div>
      )}
    </main>
  );
}

/** The preview of a stored product. */
export function RealPreviewScreen({ id, first, initial }: Pick<PreviewScreenProps, 'first' | 'initial'> & { id: string }) {
  const address = `/admin/preview/products/${encodeURIComponent(id)}/frame`;
  const check = useCallback(async (): Promise<CheckAnswer> => {
    const answer = await fetch(`/api/admin/products/preview?id=${encodeURIComponent(id)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    });
    if (!answer.ok) throw new Error('The preview could not be read.');
    return (await answer.json()) as CheckAnswer;
  }, [id]);
  return (
    <PreviewScreen
      first={first}
      initial={initial}
      check={check}
      productHref={`/admin/products/${encodeURIComponent(id)}`}
      frameSrc={(view, waiting) => {
        const query = new URLSearchParams({ ...(view === 'list' ? { view } : {}), ...(waiting ? { waiting: '1' } : {}) }).toString();
        return query ? `${address}?${query}` : address;
      }}
    />
  );
}
