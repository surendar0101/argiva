'use client';

import { Button } from '@argiva/ui';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import styles from '../admin.module.css';
import type { PublishState } from '../form-state';
import { ReloadOffer } from '../pricing/save-status';
import { useAdminAction } from '../use-admin-action';
import { useHydrated } from '../use-hydrated';
import { plural } from './price-cells';
import own from './prices.module.css';
import { MAX_PUBLISH, type PublishAction, type PublishMode, type PublishRowInput } from './types';

/** A ticked price that can be published, in the order shown. */
export interface Publishable {
  send: PublishRowInput;
  /** A typed price that publishing replaces with the calculated one. */
  replacesTyped: boolean;
  /** The new customer price less the one now: above zero goes up, below goes down. */
  changePaise: number;
  /** A request waiting for this price, which publishing replaces. */
  replacesWaiting: boolean;
}

/**
 * Wraps a publish action: when it answers `done`, `onDone` is told which rows were sent. The tables
 * use it to untick them (a row left out as out of date too, which the person must look at again), so
 * a second press cannot send the same rows, or the same change, again. An error answer changes nothing.
 * The latest `action` and `onDone` are used, so `onDone` sees what is on screen when the answer comes.
 */
export function useAfterPublished(action: PublishAction, onDone: (sent: PublishRowInput[]) => void): PublishAction {
  const latest = useRef({ action, onDone });
  useEffect(() => {
    latest.current = { action, onDone };
  });
  return useCallback(async (rows) => {
    const state = await latest.current.action(rows);
    if (state.status === 'done') latest.current.onDone(rows);
    return state;
  }, []);
}

/** What publishing did, announced to screen readers; each price left out is named with its reason. */
export function PublishResult({
  state,
  pending,
  resultRef,
  errorRef,
}: {
  state: PublishState;
  pending: boolean;
  resultRef: RefObject<HTMLDivElement | null>;
  errorRef: RefObject<HTMLParagraphElement | null>;
}) {
  const done = !pending && state.status === 'done' ? state : null;
  const error = !pending && state.status === 'error' ? state : null;
  return (
    <>
      <div ref={resultRef} role="status" tabIndex={-1} className={done ? styles.success : styles.quiet}>
        {pending ? 'Publishing…' : done ? done.message : ''}
        {done && done.skipped.length ? (
          <ul className={own.skipped}>
            {done.skipped.map((skipped, index) => (
              <li key={`${skipped.name}-${index}`}>
                <strong>{skipped.name}:</strong> {skipped.message}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {error ? (
        <>
          <p ref={errorRef} className={styles.error} role="alert" tabIndex={-1}>
            {error.message}
          </p>
          {error.reload ? <ReloadOffer /> : null}
        </>
      ) : null}
    </>
  );
}

/**
 * The Publish button, the check before anything is saved, and the result. The button states how many
 * prices are ticked, hidden ones too. At most 200 are published at a time, the first 200 shown.
 */
export function PublishPanel({
  items,
  mode,
  action,
  showButton = true,
}: {
  items: Publishable[];
  mode: PublishMode;
  action: PublishAction;
  /** Off when there is no price left to publish; the answer to the last publish is still shown. */
  showButton?: boolean;
}) {
  const { state, pending, run } = useAdminAction<PublishState, PublishRowInput[]>(action);
  const hydrated = useHydrated();
  const [checking, setChecking] = useState(false);
  const check = useRef<HTMLElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const problem = useRef<HTMLParagraphElement>(null);

  const total = items.length;
  const sent = items.slice(0, MAX_PUBLISH);
  const replaced = sent.filter((item) => item.replacesTyped).length;
  const waiting = sent.filter((item) => item.replacesWaiting).length;
  const up = sent.filter((item) => item.changePaise > 0).length;
  const down = sent.filter((item) => item.changePaise < 0).length;
  const direction = [up > 0 && `${plural(up, 'price goes', 'prices go')} up`, down > 0 && `${plural(down, 'price goes', 'prices go')} down`]
    .filter(Boolean)
    .join(' and ');
  const left = total - sent.length;

  useEffect(() => {
    if (checking) check.current?.focus();
  }, [checking]);
  useEffect(() => {
    if (state.status === 'done') result.current?.focus();
    else if (state.status === 'error') problem.current?.focus();
  }, [state]);

  function publish() {
    if (pending) return;
    setChecking(false);
    run(sent.map((item) => item.send));
  }

  const label = left ? `Publish ${sent.length} of ${total} ticked prices` : `Publish ${plural(total, 'ticked price', 'ticked prices')}`;
  return (
    <div className={own.panel}>
      {left ? (
        <p>Publish up to {MAX_PUBLISH} at a time. The first {MAX_PUBLISH} shown will be published; {left} stay ticked for next time.</p>
      ) : null}
      {checking ? (
        <section ref={check} tabIndex={-1} aria-labelledby="publish-check">
          <h2 id="publish-check">Check before publishing</h2>
          <p>
            {mode === 'apply'
              ? `${plural(sent.length, 'price', 'prices')} will be saved and apply now.`
              : `${plural(sent.length, 'price', 'prices')} will be sent to the Owner for approval. Nothing changes until the Owner approves ${sent.length === 1 ? 'it' : 'them'}.`}
          </p>
          {direction ? <p>{direction}.</p> : null}
          {waiting ? <p>{plural(waiting, 'waiting request', 'waiting requests')} will be replaced.</p> : null}
          {replaced ? (
            <p>
              {plural(replaced, 'typed price', 'typed prices')} will be replaced by the calculated price.
            </p>
          ) : null}
          <div className={styles.actions}>
            <Button aria-disabled={pending || undefined} onClick={publish}>
              {mode === 'apply' ? `Publish ${plural(sent.length, 'price', 'prices')}` : `Send ${plural(sent.length, 'price', 'prices')} for approval`}
            </Button>
            <Button variant="outline" onClick={() => setChecking(false)}>
              Go back
            </Button>
          </div>
        </section>
      ) : showButton ? (
        <div className={styles.actions}>
          <Button disabled={!hydrated || total === 0} aria-disabled={pending || undefined} onClick={() => !pending && setChecking(true)}>
            {label}
          </Button>
        </div>
      ) : null}
      <PublishResult state={state} pending={pending} resultRef={result} errorRef={problem} />
    </div>
  );
}
