'use client';

import { Button } from '@argiva/ui';
import { useEffect, useRef, useState } from 'react';
import type { ChangeRow } from '../../../lib/change-view';
import styles from '../admin.module.css';
import { IDLE, type BatchDecisionState, type BatchStepState, type DecisionState } from '../form-state';
import { useAdminAction } from '../use-admin-action';
import { useHydrated } from '../use-hydrated';
import { BatchCard, BatchSheet, group, items, type Batch, type BatchDecision, type BatchOutcome } from './batch-card';
import { ChangeTable } from './change-table';
import { ReloadOffer } from './save-status';

export interface ApprovalView {
  id: string;
  kind: 'silver_category' | 'charge_template' | 'size_price' | 'piece_price' | 'product_offer' | 'size_offer' | 'piece_offer';
  /** For a price or offer, the product's name. */
  name: string;
  /** For a price or offer: "Size 12", "One size", "Piece KADA-3" or "Whole product". */
  target?: string | undefined;
  isNew: boolean;
  /** For a price. */
  productCode?: string | undefined;
  /** For a piece-rate size price: pieces waiting for a price that approving would put on sale. */
  waitingPieces?: number | undefined;
  /** The stored request cannot be read, so there is nothing to compare. */
  unreadable?: boolean | undefined;
  /** For an offer: the request is to take the offer away. */
  removes?: boolean | undefined;
  /** For an offer on a size or piece: the price in use, already written out. */
  normalText?: string | undefined;
  requestedBy: string;
  /** Already written out for reading. */
  when: string;
  stale: boolean;
  nameTaken: boolean;
  /** Out of date only until a newer request for the same silver rate is approved. */
  overtaken?: boolean | undefined;
  rows: ChangeRow[];
  /** The batch a Manager sent it in; it is then shown in that batch's card. */
  batchId?: string | null | undefined;
  /** For a price: the final price in paise, before and after. */
  amounts?: { before: number; after: number } | undefined;
  /** For a silver category: the rate a gram in paise, before and after. */
  rate?: { before: number; after: number } | undefined;
}

const KIND = {
  silver_category: 'category',
  charge_template: 'charge template',
  size_price: 'price',
  piece_price: 'price',
  product_offer: 'offer',
  size_offer: 'offer',
  piece_offer: 'offer',
} as const;

const isPrice = (request: ApprovalView) => request.kind === 'size_price' || request.kind === 'piece_price';
const isOffer = (request: ApprovalView) => KIND[request.kind] === 'offer';

/** The item's name; for a price, with the size or piece. */
const named = (request: ApprovalView) => (request.target ? `${request.name}, ${request.target}` : request.name);

const title = (request: ApprovalView) => {
  if (isOffer(request)) return `${request.removes ? 'Remove offer' : request.isNew ? 'New offer' : 'Offer change'}: ${named(request)}`;
  return isPrice(request)
    ? `${request.isNew ? 'New price' : 'Price change'}: ${named(request)}`
    : `${request.isNew ? `New ${KIND[request.kind]}` : `Change to ${KIND[request.kind]}`}: ${request.name}`;
};

const HELD_PRICE = 'It uses the new silver rate, so it is approved with its batch.';
const HELD_RATE = 'This rate is decided with its prices: approve all or send back.';

/** The most requests the Owner can decide in one go. The service holds the same limit. */
const MAX_TOGETHER = 200;

const piecesGoingOnSale = (count: number) =>
  `Approving also puts ${count} waiting ${count === 1 ? 'piece' : 'pieces'} of this size on sale at this price.`;

/** Why approving would be refused, if it would, and what this person can do about it. */
function blocked(request: ApprovalView, canDecide: boolean): string | null {
  // Someone who cannot decide can only send the change again.
  const again = request.nameTaken ? 'Send the change again with a different name.' : 'Send the change again.';
  if (request.overtaken) return 'A newer request asks for the same silver rate. Approve that one first; then this can be approved.';
  if (request.stale) {
    const next = canDecide ? 'Reject it and ask for the change again.' : again;
    const what = isOffer(request)
      ? 'The offer was changed, it has ended, or it is no longer below the normal price, or the item can no longer have one'
      : isPrice(request)
        ? 'The price, or what it was worked out from (weight, silver rate, charges, rounding or GST), has changed since the request'
        : 'This was changed after the request was made';
    return `${what}, so it can no longer be approved. ${next}`;
  }
  if (request.nameTaken) {
    const next = canDecide ? 'Reject it and ask for a different name.' : again;
    return `This name is already used by another ${KIND[request.kind]}, so this cannot be approved. ${next}`;
  }
  return null;
}

/**
 * Changes waiting for the Owner: approve or reject with an optional note, or (for a Manager) just
 * see them. The answer and any note are kept here, so they stay on screen even when a request
 * leaves the list.
 */
export function ApprovalList({
  requests,
  canDecide,
  action,
  batchAction,
  wholeBatchAction,
  withoutNotes = false,
  practice = false,
}: {
  requests: ApprovalView[];
  canDecide: boolean;
  action: (data: FormData) => Promise<DecisionState>;
  /** Where given, the Owner can tick price requests and decide the ticked ones together. */
  batchAction?: (data: FormData) => Promise<BatchDecisionState>;
  /** Where given, the Owner can approve or send back a Manager's batch as one. */
  wholeBatchAction?: (data: FormData) => Promise<BatchStepState>;
  /** Practice keeps no notes, so it offers none. */
  withoutNotes?: boolean;
  /** What was decided starts "Practice:". */
  practice?: boolean;
}) {
  const { state, pending, run } = useAdminAction(action);
  const together = useAdminAction<BatchDecisionState>(batchAction ?? (() => Promise.resolve(IDLE)));
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const answer = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const hydrated = useHydrated();
  const list = useRef<HTMLDivElement>(null);

  const error = !pending && state.status === 'error' ? state : null;
  // The request the error is about may no longer be listed.
  const gone = error !== null && !requests.some((request) => request.id === error.requestId);

  useEffect(() => {
    if (state.status === 'idle') return;
    const wanted = state.status === 'error' && state.field === 'note' ? 'textarea[aria-invalid="true"]' : '[data-answer]';
    list.current?.querySelector<HTMLElement>(wanted)?.focus();
  }, [state]);

  // Only requests still listed count: a decided one leaves the list.
  const { batches, singles } = group(requests);
  const prices = canDecide && batchAction ? singles.filter(isPrice) : [];
  /** The batch being approved or sent back, as it was when the sheet opened. */
  const [asking, setAsking] = useState<{ batch: Batch; decision: BatchDecision } | null>(null);
  const [decided, setDecided] = useState<BatchOutcome | null>(null);
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (decided) outcome.current?.focus();
  }, [decided]);
  const ticked = prices.filter((request) => ticks[request.id]);
  const busy = pending || together.pending;
  const done = !together.pending && together.state.status === 'done' ? together.state : null;
  const failed = !together.pending && together.state.status === 'error' ? together.state : null;

  useEffect(() => {
    if (together.state.status !== 'idle') answer.current?.focus();
  }, [together.state]);

  function decideTogether(decision: 'approve' | 'reject') {
    if (busy || ticked.length === 0 || ticked.length > MAX_TOGETHER) return;
    const data = new FormData();
    data.set('decision', decision);
    for (const request of ticked) data.append('requestId', request.id);
    together.run(data);
  }

  function decide(requestId: string, decision: 'approve' | 'reject') {
    if (pending) return;
    const data = new FormData();
    data.set('requestId', requestId);
    data.set('decision', decision);
    data.set('note', notes[requestId] ?? '');
    run(data);
  }

  /** `besideNote`: the message is already shown at the note box. */
  const problem = (shown: NonNullable<typeof error>, besideNote: boolean) => (
    <>
      {besideNote ? null : (
        <p className={styles.error} role="alert" tabIndex={-1} data-answer>
          {shown.message}
        </p>
      )}
      {shown.reload ? <ReloadOffer /> : null}
    </>
  );

  /** `held`: decided only with its batch, so it cannot be approved here (nor, for the rate, rejected). */
  const card = (request: ApprovalView, held?: 'price' | 'rate') => {
    const mine = error?.requestId === request.id ? error : null;
    const noteError = mine?.field === 'note' ? mine.message : null;
    const why = blocked(request, canDecide);
    const id = `request-${request.id}`;
    const decideButton = (decision: 'approve' | 'reject', label: string) => (
      <Button
        variant={decision === 'approve' ? 'primary' : 'outline'}
        disabled={!hydrated}
        aria-disabled={pending || undefined}
        onClick={() => decide(request.id, decision)}
      >
        {label}{' '}
        <span className="argiva-visually-hidden">the change to {named(request)}</span>
      </Button>
    );
    return (
      <li key={request.id} className={styles.card} aria-labelledby={`${id}-title`}>
        {prices.includes(request) ? (
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={ticks[request.id] ?? false}
              onChange={(event) => setTicks((all) => ({ ...all, [request.id]: event.target.checked }))}
            />
            <span>
              Tick <span className="argiva-visually-hidden">{named(request)}</span>
            </span>
          </label>
        ) : null}
        <h3 id={`${id}-title`}>{title(request)}</h3>
        <p className={styles.hint}>
          Asked by {request.requestedBy} on {request.when}
        </p>
        {request.productCode ? <p className={styles.email}>Product code {request.productCode}</p> : null}
        {why ? <p className={styles.warning}>{why}</p> : null}
        {request.normalText ? <p className={styles.email}>Price in use now: {request.normalText}</p> : null}
        {request.unreadable ? (
          <p>The requested {isOffer(request) ? 'offer' : 'price'} cannot be read.</p>
        ) : (
          <ChangeTable name={named(request)} rows={request.rows} />
        )}
        {!why && request.waitingPieces ? <p>{piecesGoingOnSale(request.waitingPieces)}</p> : null}
        {canDecide && held ? <p>{held === 'price' ? HELD_PRICE : HELD_RATE}</p> : null}
        {canDecide && held === 'rate' ? null : canDecide ? (
          <>
            {withoutNotes ? null : (
              <div className={styles.field}>
                <label htmlFor={`${id}-note`}>
                  Note{' '}
                  <span className="argiva-visually-hidden">about {named(request)}</span>
                </label>
                <p id={`${id}-hint`} className={styles.hint}>
                  Optional, up to 500 characters. It is kept with your decision; it is not shown on screen yet.
                </p>
                <textarea
                  id={`${id}-note`}
                  className={styles.input}
                  rows={2}
                  value={notes[request.id] ?? ''}
                  onChange={(event) => setNotes((all) => ({ ...all, [request.id]: event.target.value }))}
                  aria-invalid={noteError ? true : undefined}
                  aria-describedby={noteError ? `${id}-hint ${id}-error` : `${id}-hint`}
                />
                {noteError ? (
                  <p id={`${id}-error`} className={styles.error} role="alert">
                    {noteError}
                  </p>
                ) : null}
              </div>
            )}
            {mine ? problem(mine, mine.field === 'note') : null}
            <div className={styles.actions}>
              {why || held ? null : decideButton('approve', 'Approve')}
              {decideButton('reject', 'Reject')}
            </div>
          </>
        ) : why ? null : (
          <p>Waiting for the Owner.</p>
        )}
      </li>
    );
  };

  return (
    <div ref={list} className={styles.form}>
      <p className={state.status === 'success' && !pending ? styles.success : styles.quiet} role="status" tabIndex={-1} data-answer={state.status === 'success' || undefined}>
        {pending ? 'Working…' : state.status === 'success' ? state.message : ''}
      </p>
      {batchAction && canDecide ? (
        <div ref={answer} tabIndex={-1}>
          <p className={done ? styles.success : styles.quiet} role="status">
            {together.pending ? 'Working…' : done ? done.message : ''}
          </p>
          {done?.skipped.length ? (
            <ul>
              {done.skipped.map((skipped) => (
                <li key={skipped.id}>
                  <strong>{skipped.name}:</strong> {skipped.message}
                </li>
              ))}
            </ul>
          ) : null}
          {failed ? (
            <>
              <p className={styles.error} role="alert">
                {failed.message}
              </p>
              {failed.reload ? <ReloadOffer /> : null}
            </>
          ) : null}
        </div>
      ) : null}
      {prices.length > 0 ? (
        <div className={styles.notice}>
          <p>Tick price requests to approve or reject them together. Each one is checked on its own.</p>
          {ticked.length > MAX_TOGETHER ? <p>Decide up to {MAX_TOGETHER} at a time. Untick some, then decide the rest next.</p> : null}
          <div className={styles.actions}>
            <Button variant="outline" onClick={() => setTicks(Object.fromEntries(prices.map((request) => [request.id, true])))}>
              Tick all price requests
            </Button>
            <Button variant="outline" onClick={() => setTicks({})}>
              Untick all
            </Button>
          </div>
          <div className={styles.actions}>
            <Button
              disabled={!hydrated}
              aria-disabled={busy || ticked.length === 0 || ticked.length > MAX_TOGETHER || undefined}
              onClick={() => decideTogether('approve')}
            >
              Approve ticked prices ({ticked.length})
            </Button>
            <Button
              variant="outline"
              disabled={!hydrated}
              aria-disabled={busy || ticked.length === 0 || ticked.length > MAX_TOGETHER || undefined}
              onClick={() => decideTogether('reject')}
            >
              Reject ticked prices ({ticked.length})
            </Button>
          </div>
        </div>
      ) : null}
      {decided ? (
        <div ref={outcome} tabIndex={-1}>
          <p className={styles.success} role="status">
            {practice ? `Practice: ${decided.text}` : decided.text}
          </p>
          {decided.skipped.length ? (
            <ul>
              {decided.skipped.map((skipped) => (
                <li key={skipped.id}>
                  <strong>{skipped.name}:</strong> <span>{skipped.message}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {asking && wholeBatchAction ? (
        <BatchSheet
          batch={asking.batch}
          decision={asking.decision}
          action={wholeBatchAction}
          onDone={(done) => {
            setAsking(null);
            setDecided(done);
          }}
          onClose={(left) => {
            setAsking(null);
            setDecided(left);
          }}
        />
      ) : null}
      {error && gone ? (
        <>
          {problem(error, false)}
          {notes[error.requestId]?.trim() ? <p className={styles.email}>Your note was not saved: {notes[error.requestId]}</p> : null}
        </>
      ) : null}
      {requests.length === 0 ? (
        <p>{canDecide ? 'Nothing is waiting for your approval.' : 'Nothing is waiting for the Owner.'}</p>
      ) : (
        <ul className={styles.people}>
          {items(requests, batches).map((item) =>
            'prices' in item ? (
              <BatchCard
                key={item.batchId}
                batch={item}
                canDecide={canDecide && Boolean(wholeBatchAction)}
                waiting={!canDecide}
                ready={hydrated}
                onDecide={(decision) => {
                  setDecided(null);
                  setAsking({ batch: item, decision });
                }}
              >
                {[...item.rates, ...item.prices].map((request) =>
                  card(request, !item.rates.length ? undefined : isPrice(request) ? 'price' : 'rate'),
                )}
              </BatchCard>
            ) : (
              card(item)
            ),
          )}
        </ul>
      )}
    </div>
  );
}
