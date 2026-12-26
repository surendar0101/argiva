'use client';

/** The bar over the ticked products, its sheets, and what is said after them. Round 4 section 2.6. */
import { indiaDate } from '@argiva/domain';
import { useRef, useState } from 'react';
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import { EndOfferSheet, type EndItem, type Ended } from '../../../components/admin/price-sheets/end-offer-sheet';
import { OfferSheet, type OfferSaved } from '../../../components/admin/price-sheets/offer-sheet';
import { shortDay } from '../../../components/admin/price-sheets/words';
import { previewAll, saveAll, type BulkDesk, type Sent } from './bulk';
import styles from './list.module.css';

type Open = null | { sheet: 'more' } | { sheet: 'offer'; ids: string[] } | { sheet: 'end'; items: EndItem[] };

const products = (count: number) => `${count} ${count === 1 ? 'product' : 'products'}`;

export interface Outcome {
  line: string;
  skipped: string[];
}

/** `startsOn` is the first day of an offer just saved. */
function saidOf({ mode, done, withdrawn, skipped }: OfferSaved, startsOn: string): Outcome {
  const later = startsOn > indiaDate(new Date());
  const lines = [
    mode === 'requested'
      ? `Offer for ${products(done)} sent for approval.`
      : later
        ? `Offer scheduled for ${shortDay(startsOn)} on ${products(done)}.`
        : `Offer saved on ${products(done)}.`,
  ];
  if (withdrawn) lines.push(`${withdrawn} waiting ${withdrawn === 1 ? 'request' : 'requests'} taken back.`);
  return { line: lines.join(' '), skipped: skippedLines(skipped) };
}

const skippedLines = (skipped: OfferSaved['skipped']) => skipped.map(({ name, message }) => `${name}: ${message}`);

export function BulkBar({
  desk,
  ids,
  request,
  offline,
  unread,
  pending,
  hidden,
  clear,
  onSaved,
  onUnsure,
}: {
  desk: BulkDesk;
  ids: string[];
  /** A Manager's offer is a request. */
  request: boolean;
  offline: boolean;
  /** The list could not be read: nothing is done to rows nobody can see. */
  unread: boolean;
  /** "Tick all that match" is being read. */
  pending: boolean;
  /** How many ticked ones are not on screen, in words. */
  hidden: string;
  clear: () => void;
  /** `saved` are unticked; the rest stay ticked. */
  onSaved: (outcome: Outcome, saved: string[]) => void;
  /** A sheet closed after a send with no full answer. */
  onUnsure: () => void;
}) {
  const [open, setOpen] = useState<Open>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState<string | undefined>();
  const [reading, setReading] = useState(false);
  const tokens = useRef(new Map<string, string>());
  const idle = !ids.length || reading || pending;
  const disabled = idle || offline || unread;
  const reason = offline ? 'Needs a connection.' : null;
  const close = () => setOpen(null);

  const offer = async (input: Parameters<typeof saveAll>[1]) => {
    const result = await saveAll(desk, input, tokens.current, (sent, of) =>
      setSending(`${request ? 'Sending' : 'Publishing'} ${sent} of ${of}…`),
    );
    if (result.ok || !result.partial) return result;
    // Part of it went through: said here and on the list, and unticked, while the sheet stays for a retry.
    const said = saidOf(result.partial.saved, input.offer.startsOn ?? '');
    onSaved(said, result.partial.ids);
    const left = said.skipped.length ? ` Left out: ${said.skipped.join(' ')}` : '';
    return { ...result, message: `${said.line} ${result.message}${left}` };
  };
  const ended = ({ text, skipped, saved }: Ended) => {
    close();
    onSaved({ line: text, skipped: skippedLines(skipped) }, saved);
  };

  /** Ending needs each offer's version and state; the preview is what reads them. */
  async function readOffers() {
    setProblem(null);
    setReading(true);
    setOpen(null);
    const answer = await previewAll(desk, ids, { percentBasisPoints: 1000, startsOn: null, endsOn: null }).catch(() => null);
    setReading(false);
    if (!answer?.ok) return setProblem(answer ? answer.message : 'Could not read the offers. Try again.');
    const items = answer.rows
      .filter((row) => row.current === 'running' || row.current === 'upcoming')
      .map(
        (row): EndItem => ({
          target: { type: 'product', id: row.productId },
          productId: row.productId,
          name: row.name,
          expectedVersion: row.expectedVersion,
          effect: row.current === 'upcoming' ? 'not_started' : row.ownOffers ? 'covered' : 'full',
          waiting: false,
        }),
      );
    if (!items.length) return setProblem('None of the ticked products has a running or scheduled offer on the whole product.');
    setOpen({ sheet: 'end', items });
  }

  const scheduled = open?.sheet === 'end' ? open.items.filter((item) => item.effect === 'not_started').length : 0;

  return (
    <>
      <div className={styles.bulk} role="group" aria-label="Ticked products">
        <span className={styles.bulkCount} role="status">
          <strong>{ids.length} ticked</strong>
          {offline ? <span className={styles.note}>Needs a connection</span> : null}
          {hidden ? <span className={styles.note}>{hidden}</span> : null}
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
          // "Clear ticks" needs no connection.
          disabled={idle}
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
          save={offer}
          onDone={(saved, startsOn) => {
            close();
            onSaved(saidOf(saved, startsOn), (saved as Sent).partial?.ids ?? []);
          }}
          onClose={(unsure) => {
            close();
            if (unsure) onUnsure();
          }}
        />
      ) : null}
      {open?.sheet === 'end' ? (
        <EndOfferSheet
          items={open.items}
          request={request}
          extra={
            scheduled
              ? [
                  `${scheduled} scheduled ${scheduled === 1 ? 'offer' : 'offers'} ${
                    request ? 'will be cancelled once the Owner approves' : scheduled === 1 ? 'is cancelled' : 'are cancelled'
                  }.`,
                ]
              : []
          }
          reason={reason}
          save={desk.save}
          onDone={ended}
          onClose={(left) => (left ? ended(left) : close())}
        />
      ) : null}
    </>
  );
}
