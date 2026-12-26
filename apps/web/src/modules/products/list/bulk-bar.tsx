'use client';

/** The bar over the ticked products, its sheets, and what is said after them. Round 4 section 2.6. */
import { indiaDate } from '@argiva/domain';
import { useRef, useState } from 'react';
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import { ConfirmSheet } from '../../../components/admin/price-sheets/confirm-sheet';
import { OfferSheet, type OfferSaved } from '../../../components/admin/price-sheets/offer-sheet';
import { previewAll, saveAll, type BulkDesk } from './bulk';
import styles from './list.module.css';

type Items = Parameters<BulkDesk['save']>[0]['items'];
type Open = null | { sheet: 'more' } | { sheet: 'offer'; ids: string[] } | { sheet: 'end'; items: Items; kept: boolean };

const products = (count: number) => `${count} ${count === 1 ? 'product' : 'products'}`;

export interface Outcome {
  line: string;
  skipped: string[];
}

function saidOf(saved: OfferSaved, ending: boolean): Outcome {
  const { mode, done, withdrawn, skipped } = saved;
  const lines = [
    mode === 'requested'
      ? `${ending ? 'End of offer' : 'Offer'} for ${products(done)} sent for approval.`
      : `Offer ${ending ? 'ended' : 'saved'} on ${products(done)}.`,
  ];
  if (withdrawn) lines.push(`${withdrawn} waiting ${withdrawn === 1 ? 'request' : 'requests'} taken back.`);
  return { line: lines.join(' '), skipped: skipped.map(({ name, message }) => `${name}: ${message}`) };
}

export function BulkBar({
  desk,
  ids,
  request,
  offline,
  unread,
  clear,
  onSaved,
}: {
  desk: BulkDesk;
  ids: string[];
  /** A Manager's offer is a request. */
  request: boolean;
  offline: boolean;
  /** The list could not be read: nothing is done to rows nobody can see. */
  unread: boolean;
  clear: () => void;
  /** The ids that were skipped stay ticked. */
  onSaved: (outcome: Outcome, skipped: string[]) => void;
}) {
  const [open, setOpen] = useState<Open>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState<string | undefined>();
  const [reading, setReading] = useState(false);
  const tokens = useRef(new Map<string, string>());
  const disabled = !ids.length || offline || unread || reading;
  const reason = offline ? 'Needs a connection.' : null;
  const close = () => setOpen(null);

  const save = (input: Parameters<BulkDesk['save']>[0]) =>
    saveAll(desk, input, tokens.current, (sent, of) => setSending(`${request ? 'Sending' : 'Publishing'} ${sent} of ${of}…`));
  const done = (saved: OfferSaved, ending: boolean) => {
    close();
    onSaved(
      saidOf(saved, ending),
      saved.skipped.map(({ target }) => target.id),
    );
  };

  /** Ending needs each offer's version; the preview is what reads them. */
  async function readOffers() {
    setProblem(null);
    setReading(true);
    setOpen(null);
    const answer = await previewAll(desk, ids, { percentBasisPoints: 1000, startsOn: null, endsOn: null }).catch(() => null);
    setReading(false);
    if (!answer?.ok) return setProblem(answer ? answer.message : 'Could not read the offers. Try again.');
    const offered = answer.rows.filter((row) => row.replaces);
    if (!offered.length) return setProblem('None of the ticked products has an offer on the whole product.');
    setSending(undefined);
    setOpen({
      sheet: 'end',
      items: offered.map(({ productId, expectedVersion }) => ({ productId, expectedVersion })),
      kept: answer.rows.some((row) => row.ownOffers > 0),
    });
  }

  return (
    <>
      <div className={styles.bulk} role="group" aria-label="Ticked products">
        <span className={styles.bulkCount} role="status">
          <strong>{ids.length} ticked</strong>
          {offline ? <span className={styles.note}>Needs a connection</span> : null}
          {reading ? <span className={styles.note}>Reading the offers…</span> : null}
        </span>
        <button
          type="button"
          className={styles.primary}
          disabled={disabled}
          onClick={() => setProblem(desk.changePrices(ids) ? null : 'Could not open Change many with these products.')}
        >
          Change prices
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={disabled}
          onClick={() => {
            setProblem(null);
            setSending(undefined);
            setOpen({ sheet: 'offer', ids });
          }}
        >
          Put on offer
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={disabled}
          aria-label="More for ticked products"
          onClick={() => setOpen({ sheet: 'more' })}
        >
          …
        </button>
        {problem ? (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        ) : null}
      </div>
      {open?.sheet === 'more' ? (
        <ModalSheet title="Ticked products" onClose={close}>
          <div className={styles.choices}>
            <button type="button" className={styles.button} disabled={offline || unread} onClick={() => void readOffers()}>
              End offers
            </button>
            <button
              type="button"
              className={styles.button}
              onClick={() => {
                clear();
                close();
              }}
            >
              Clear ticks
            </button>
          </div>
        </ModalSheet>
      ) : null}
      {open?.sheet === 'offer' ? (
        <OfferSheet
          count={open.ids.length}
          today={indiaDate(new Date())}
          lookId={desk.lookId}
          request={request}
          reason={reason}
          busyLabel={sending}
          preview={(offer) => previewAll(desk, open.ids, offer)}
          save={save}
          onDone={(saved) => done(saved, false)}
          onClose={close}
        />
      ) : null}
      {open?.sheet === 'end' ? (
        <ConfirmSheet
          title={`End the offer on ${products(open.items.length)}?`}
          lines={[
            request ? 'Customers see the full price once the Owner approves.' : 'Customers see the full price at once.',
            ...(open.kept ? ['Offers on single sizes or pieces stay. End those in Prices, Offers.'] : []),
          ]}
          action={request ? 'Send for approval' : 'End offers'}
          busyLabel={sending ?? (request ? 'Sending…' : 'Publishing…')}
          reason={reason}
          onConfirm={async (token) => {
            const result = await save({ token, items: open.items, offer: null });
            if (!result.ok) return result.message;
            done(result, true);
          }}
          onClose={close}
        />
      ) : null}
    </>
  );
}
