'use client';

/**
 * Preview, on the product page. The tab opens inside the tap, so that no pop-up blocker stops it, and
 * is sent to the preview once the save on its way has answered. One tab, used again.
 */
import { useEffect, useRef, useState } from 'react';
import page from '../page/page.module.css';
import { useDrafts } from '../page/drafts';
import { TypedSheet } from '../page/typed-sheet';
import { useSavePage, useSaves } from '../saves/use-field';
import styles from './preview.module.css';

const TAB = 'argiva-preview';
const WATCH_MS = 500;

/** `inBar`: the one in the Ready bar, which shows on a phone too. */
export function PreviewButton({ href, inBar = false }: { href: string; inBar?: boolean }) {
  const engine = useSaves();
  const { offline } = useSavePage();
  const [saving, setSaving] = useState(false);
  const { drafts } = useDrafts();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<'failed' | 'blocked' | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const watch = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearInterval(watch.current), []);

  function send(tab: Window) {
    tab.location.replace(href);
    tab.focus();
    window.clearInterval(watch.current);
    // Closing the preview brings the person back here, to the button they left from.
    watch.current = window.setInterval(() => {
      if (!tab.closed) return;
      window.clearInterval(watch.current);
      if (!document.activeElement || document.activeElement === document.body) button.current?.focus();
    }, WATCH_MS);
  }

  async function open(anyway = false) {
    if (saving) return;
    // Typed prices and rows are not in the preview. The tab is opened by the answer's own tap.
    if (!anyway && drafts.count().any) return setAsking(true);
    setProblem(null);
    const tab = window.open('', TAB);
    const fresh = tab?.location.href === 'about:blank';
    if (tab && fresh) {
      tab.document.title = 'Preview';
      tab.document.body.textContent = 'Saving…';
    }
    setSaving(true);
    await engine.idle();
    setSaving(false);
    if (engine.page().unsaved > 0) {
      // A tab that already holds a preview stays as it was.
      if (fresh) tab?.close();
      button.current?.focus();
      setProblem('failed');
    } else if (tab && !tab.closed) send(tab);
    else setProblem('blocked');
  }

  return (
    <div className={inBar ? `${styles.preview} ${styles.inBar}` : styles.preview}>
      <button ref={button} type="button" className={page.button} disabled={offline} aria-busy={saving} onClick={() => void open()}>
        {saving ? 'Saving…' : 'Preview'}
      </button>
      {offline ? <p className={styles.why}>Needs a connection</p> : null}
      {problem === 'failed' && !offline ? (
        <div className={styles.said} role="alert">
          <span>Could not save.</span>
          <button
            type="button"
            className={page.link}
            onClick={() => {
              engine.retry();
              void open(true);
            }}
          >
            Try again
          </button>
          <button
            type="button"
            className={page.link}
            onClick={() => {
              setProblem(null);
              const tab = window.open('', TAB);
              if (tab) send(tab);
              else setProblem('blocked');
            }}
          >
            Preview the last saved version
          </button>
        </div>
      ) : null}
      {problem === 'blocked' ? (
        <p className={styles.said} role="alert">
          <a href={href} target={TAB} onClick={() => setProblem(null)}>
            Open the preview
          </a>
        </p>
      ) : null}
      {asking ? (
        <TypedSheet
          count={drafts.count()}
          lead="The preview shows saved prices and stock only."
          goOn={{
            words: 'Preview anyway',
            run: () => {
              setAsking(false);
              void open(true);
            },
          }}
          onStay={() => setAsking(false)}
        />
      ) : null}
    </div>
  );
}
