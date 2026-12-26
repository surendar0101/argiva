'use client';

/**
 * A Manager's batch in Approvals: the prices sent together, with any new silver rate, approved or sent
 * back as one. More than 200 go in steps. Each step has its own one-time token, kept until that step
 * has been answered, so a retry decides nothing twice.
 */
import { Button } from '@argiva/ui';
import { useRef, useState, type ReactNode } from 'react';
import { newToken } from '../../../lib/new-token';
import { formatRupees } from '../../../lib/rupees';
import { useOffline } from '../../../modules/prices/use-offline';
import styles from '../admin.module.css';
import type { BatchStepState } from '../form-state';
import { ConfirmSheet } from '../price-sheets/confirm-sheet';
import type { ApprovalView } from './approval-list';

/** The most the service decides in one call. */
const PER_STEP = 200;

export interface Batch {
  batchId: string;
  /** The new rates still waiting with it. */
  rates: ApprovalView[];
  prices: ApprovalView[];
}

export type BatchDecision = 'approve' | 'reject';

export interface BatchOutcome {
  text: string;
  skipped: { id: string; name: string; message: string }[];
}

const RATE_CHANGED = 'The silver category was changed after this was sent, so it may no longer be approvable.';

const isPrice = (request: ApprovalView) => request.kind === 'size_price' || request.kind === 'piece_price';

/** The batches with prices waiting, and everything that is decided on its own. */
export function group(requests: ApprovalView[]): { batches: Map<string, Batch>; singles: ApprovalView[] } {
  const batches = new Map<string, Batch>();
  for (const request of requests) {
    if (!request.batchId || !isPrice(request)) continue;
    const batch = batches.get(request.batchId) ?? { batchId: request.batchId, rates: [], prices: [] };
    batch.prices.push(request);
    batches.set(request.batchId, batch);
  }
  const singles: ApprovalView[] = [];
  for (const request of requests) {
    const batch = request.batchId ? batches.get(request.batchId) : undefined;
    if (!batch) singles.push(request);
    else if (!isPrice(request)) batch.rates.push(request);
  }
  return { batches, singles };
}

/** The list in the order asked for, a batch standing where its first request did. */
export function items(requests: ApprovalView[], batches: Map<string, Batch>): (ApprovalView | Batch)[] {
  const placed = new Set<string>();
  return requests.flatMap((request): (ApprovalView | Batch)[] => {
    const batch = request.batchId ? batches.get(request.batchId) : undefined;
    if (!batch) return [request];
    if (placed.has(batch.batchId)) return [];
    placed.add(batch.batchId);
    return [batch];
  });
}

const counted = (count: number) => `${count} ${count === 1 ? 'price' : 'prices'}`;

/** ", 6% more" for the prices together; nothing where there is no old price to compare. */
function change(prices: ApprovalView[]): string {
  let before = 0;
  let after = 0;
  for (const { amounts } of prices) {
    before += amounts?.before ?? 0;
    after += amounts?.after ?? 0;
  }
  if (!before || before === after) return '';
  const percent = Math.round((Math.abs(after - before) / before) * 100);
  return `, ${percent ? `${percent}%` : 'under 1%'} ${after > before ? 'more' : 'less'}`;
}

const big = ({ amounts }: ApprovalView) => Boolean(amounts) && Math.abs(amounts!.after - amounts!.before) > amounts!.before * 0.15;

export function BatchCard({
  batch,
  canDecide,
  waiting,
  ready,
  onDecide,
  children,
}: {
  batch: Batch;
  canDecide: boolean;
  /** For someone who cannot decide. */
  waiting: boolean;
  ready: boolean;
  onDecide: (decision: BatchDecision) => void;
  /** Each request of the batch, as a list item. */
  children: ReactNode;
}) {
  const [looking, setLooking] = useState(false);
  const count = batch.prices.length;
  const first = batch.prices[0]!;
  const id = `batch-${batch.batchId}`;
  return (
    <li className={styles.card} aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>
        {first.requestedBy}: {counted(count)}
        {change(batch.prices)}
      </h3>
      {batch.rates.map((rate) =>
        rate.rate ? (
          <p key={rate.id}>
            {rate.name}: {formatRupees(rate.rate.before)} → {formatRupees(rate.rate.after)}
          </p>
        ) : null,
      )}
      <p className={styles.hint}>
        Asked by {first.requestedBy} on {first.when}
      </p>
      {batch.prices.some(big) ? <p className={styles.warning}>Big change. Check it.</p> : null}
      {batch.rates.some((rate) => rate.stale) ? (
        <p className={styles.warning}>{RATE_CHANGED}</p>
      ) : null}
      {waiting ? <p>Waiting for the Owner.</p> : null}
      <div className={styles.actions}>
        {canDecide ? (
          <Button disabled={!ready} onClick={() => onDecide('approve')}>
            {count === 1 ? 'Approve it' : `Approve all ${count}`}
          </Button>
        ) : null}
        <Button variant="outline" disabled={!ready} aria-expanded={looking} onClick={() => setLooking((open) => !open)}>
          Look at each
        </Button>
        {canDecide ? (
          <Button variant="outline" disabled={!ready} onClick={() => onDecide('reject')}>
            Send back
          </Button>
        ) : null}
      </div>
      {looking ? <ul className={styles.people}>{children}</ul> : null}
    </li>
  );
}

export function BatchSheet({
  batch,
  decision,
  action,
  onDone,
  onClose,
}: {
  batch: Batch;
  decision: BatchDecision;
  action: (data: FormData) => Promise<BatchStepState>;
  onDone: (outcome: BatchOutcome) => void;
  /** `left` is what to say when something was sent, so some may be decided; null when nothing was. */
  onClose: (left: BatchOutcome | null) => void;
}) {
  // The batch as it was when the sheet opened; the list behind changes with every step.
  const [asked] = useState(() => batch);
  const offline = useOffline();
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState(0);
  const job = useRef({ token: null as string | null, reached: 0, started: false, skipped: new Map<string, BatchOutcome['skipped'][number]>() });
  const left = useRef<BatchOutcome | null>(null);

  const count = asked.prices.length;
  const approve = decision === 'approve';
  const name = asked.prices[0]!.requestedBy;
  const noteId = `batch-${asked.batchId}-note`;

  async function confirm(sheetToken: string): Promise<string | void> {
    const now = job.current;
    for (;;) {
      now.token ??= now.started ? newToken() : sheetToken;
      now.started = true;
      setProgress(Math.min(now.reached + PER_STEP, count));
      const data = new FormData();
      data.set('batchId', asked.batchId);
      data.set('decision', decision);
      data.set('note', note);
      data.set('token', now.token);
      const skipped = () => [...now.skipped.values()];
      const sofar = now.reached ? `${approve ? 'Approved' : 'Sent back'} some of them. ` : '';
      let answer: BatchStepState;
      try {
        answer = await action(data);
      } catch {
        // No answer is not a refusal: the call may have done its work.
        left.current = { text: `${sofar}No answer came for the last step. Look at what still waits.`, skipped: skipped() };
        return `${sofar}No answer came, so it may or may not have gone through. Try again; nothing is decided twice.`;
      }
      if (answer.status === 'error') {
        left.current = now.reached ? { text: `${sofar}${answer.message}`, skipped: skipped() } : null;
        return `${sofar}${answer.message}`;
      }
      for (const one of answer.skipped) now.skipped.set(one.id, one);
      now.token = null;
      if (answer.remaining === 0) break;
      now.reached = count - answer.remaining;
    }
    const skipped = [...job.current.skipped.values()];
    const out = skipped.length;
    const words = approve ? `Approved ${counted(count - out)}.` : 'Sent back. Nothing changed for customers.';
    onDone({
      text: out ? `${words} ${out} ${out === 1 ? 'was left out and still waits' : 'were left out and still wait'}.` : words,
      skipped,
    });
  }

  const rates = asked.rates.flatMap((rate) => (rate.rate ? [`the rate ${formatRupees(rate.rate.after)} for ${rate.name}`] : []));
  const lines: ReactNode[] = approve
    ? [
        `Customers see ${count === 1 ? 'it' : 'them'} at once.`,
        ...(asked.rates.some((rate) => rate.stale) ? [RATE_CHANGED] : []),
        ...(count > PER_STEP ? [`${counted(count)} go in ${Math.ceil(count / PER_STEP)} batches of ${PER_STEP} at most.`] : []),
        'Any price that changed meanwhile is left out and stays waiting.',
      ]
    : [
        `Nothing changes for customers.${rates.length ? ' The new rate is not used.' : ''} ${name} has to send it again.`,
        <>
          <label htmlFor={noteId}>Note (optional)</label>
          <textarea id={noteId} className={styles.input} rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
        </>,
      ];

  return (
    <ConfirmSheet
      title={
        approve
          ? `Approve ${[counted(count), ...rates].join(' and ')}?`
          : `Send ${counted(count)} back?`
      }
      lines={lines}
      action={approve ? `Approve ${count}` : 'Send back'}
      busyLabel={
        !approve ? 'Sending back…' : count > PER_STEP ? `Approving ${progress} of ${count}…` : 'Approving…'
      }
      reason={offline ? 'Needs a connection.' : null}
      onConfirm={confirm}
      onClose={() => onClose(left.current)}
    />
  );
}
