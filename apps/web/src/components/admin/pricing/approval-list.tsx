'use client';

import { Button } from '@argiva/ui';
import { useEffect, useRef, useState } from 'react';
import type { ChangeRow } from '../../../lib/change-view';
import styles from '../admin.module.css';
import type { DecisionState } from '../form-state';
import { useAdminAction } from '../use-admin-action';
import { useHydrated } from '../use-hydrated';
import { ChangeTable } from './change-table';
import { ReloadOffer } from './save-status';

export interface ApprovalView {
  id: string;
  kind: 'silver_category' | 'charge_template';
  name: string;
  isNew: boolean;
  requestedBy: string;
  /** Already written out for reading. */
  when: string;
  stale: boolean;
  nameTaken: boolean;
  rows: ChangeRow[];
}

const KIND = { silver_category: 'category', charge_template: 'charge template' } as const;

const title = (request: ApprovalView) =>
  `${request.isNew ? `New ${KIND[request.kind]}` : `Change to ${KIND[request.kind]}`}: ${request.name}`;

/** Why approving would be refused, if it would, and what this person can do about it. */
function blocked(request: ApprovalView, canDecide: boolean): string | null {
  // Someone who cannot decide can only send the change again.
  const again = request.nameTaken ? 'Send the change again with a different name.' : 'Send the change again.';
  if (request.stale) {
    const next = canDecide ? 'Reject it and ask for the change again.' : again;
    return `This was changed after the request was made, so it can no longer be approved. ${next}`;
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
}: {
  requests: ApprovalView[];
  canDecide: boolean;
  action: (data: FormData) => Promise<DecisionState>;
}) {
  const { state, pending, run } = useAdminAction(action);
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

  return (
    <div ref={list} className={styles.form}>
      <p className={state.status === 'success' && !pending ? styles.success : styles.quiet} role="status" tabIndex={-1} data-answer={state.status === 'success' || undefined}>
        {pending ? 'Working…' : state.status === 'success' ? state.message : ''}
      </p>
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
          {requests.map((request) => {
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
                <span className="argiva-visually-hidden">the change to {request.name}</span>
              </Button>
            );
            return (
              <li key={request.id} className={styles.card} aria-labelledby={`${id}-title`}>
                <h3 id={`${id}-title`}>{title(request)}</h3>
                <p className={styles.hint}>
                  Asked by {request.requestedBy} on {request.when}
                </p>
                {why ? <p className={styles.warning}>{why}</p> : null}
                <ChangeTable name={request.name} rows={request.rows} />
                {canDecide ? (
                  <>
                    <div className={styles.field}>
                      <label htmlFor={`${id}-note`}>
                        Note{' '}
                        <span className="argiva-visually-hidden">about {request.name}</span>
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
                    {mine ? problem(mine, mine.field === 'note') : null}
                    <div className={styles.actions}>
                      {why ? null : decideButton('approve', 'Approve')}
                      {decideButton('reject', 'Reject')}
                    </div>
                  </>
                ) : why ? null : (
                  <p>Waiting for the Owner.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
