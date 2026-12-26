'use client';

/** Put on offer: a percentage, its dates and what each price becomes. The sheet is the review. */
import type { ThemeId } from '@argiva/design-tokens';
import type { Offer } from '@argiva/domain';
import { useEffect, useId, useRef, useState } from 'react';
import type { PricingResult } from '../../../lib/refusal-messages';
import { formatRupees, parsePercent } from '../../../lib/rupees';
import type { OfferPreviewRow, SkippedOffer } from '../../../server/admin/bulk-offers';
import type { TileFacts } from '../../../server/admin/why-price';
import { ModalSheet } from '../frame/more-sheet';
import styles from './price-sheets.module.css';
import { ShopTile } from './shop-tile';
import { shortDay } from './words';

export interface OfferSaved {
  mode: 'applied' | 'requested';
  done: number;
  withdrawn: number;
  skipped: SkippedOffer[];
}

export interface OfferSheetProps {
  /** How many products are ticked. */
  count: number;
  /** Today in India, 'YYYY-MM-DD'. */
  today: string;
  /** The shop's look, for the tile. */
  lookId: ThemeId;
  /** A Manager's offer is a request. */
  request?: boolean | undefined;
  /** Why nothing can be started now, for example "Needs a connection." */
  reason?: string | null | undefined;
  /** In place of "Publishing…", for a caller that sends in batches. */
  busyLabel?: string | undefined;
  preview: (input: {
    percentBasisPoints: number;
    startsOn: string | null;
    endsOn: string | null;
  }) => Promise<PricingResult<{ rows: OfferPreviewRow[]; tile: TileFacts | null }>>;
  save: (input: {
    token: string;
    items: { productId: string; expectedVersion: number }[];
    offer: Offer;
  }) => Promise<PricingResult<OfferSaved>>;
  onDone: (saved: OfferSaved, startsOn: string) => void;
  /** `unsure`: a send got no full answer, so something may have been saved: read the list again. */
  onClose: (unsure: boolean) => void;
}

/** Rows shown before "and 4 more"; one with something to say is always shown. */
const SHOWN = 6;
/** Typing settles this long before the prices are asked for. */
const WAIT_MS = 250;
const BAD_PERCENT = 'Percent off must be 0.01 to 99.99.';

const products = (count: number) => `${count} ${count === 1 ? 'product' : 'products'}`;

type Preview = { key: string } & ({ rows: OfferPreviewRow[]; tile: TileFacts | null } | { error: string });

/** A row with no price has nothing that could change. */
const unchanged = (row: OfferPreviewRow) => row.fromPaise !== null && row.fromPaise === row.offerFromPaise;

function Line({ row }: { row: OfferPreviewRow }) {
  const same = unchanged(row);
  return (
    <li className={styles.row}>
      <span>
        <span>{row.name}</span>
        {row.refusal ? <span className={styles.detail}>{row.refusal}</span> : null}
        {row.ownOffers ? (
          <span className={styles.detail}>
            {row.ownOffers === 1 ? '1 size keeps its own price.' : `${row.ownOffers} sizes keep their own price.`}
          </span>
        ) : null}
      </span>
      <span className={styles.amount}>
        {row.fromPaise === null ? (
          row.refusal ? null : 'No price'
        ) : same ? (
          <>
            {formatRupees(row.fromPaise)}
            <span className={styles.detail}>No change after rounding</span>
          </>
        ) : row.offerFromPaise === null ? (
          formatRupees(row.fromPaise)
        ) : (
          <>
            <s>{formatRupees(row.fromPaise)}</s> <strong>{formatRupees(row.offerFromPaise)}</strong>
          </>
        )}
      </span>
    </li>
  );
}

function shown(rows: OfferPreviewRow[]): OfferPreviewRow[] {
  const flagged = (row: OfferPreviewRow) => Boolean(row.refusal) || row.ownOffers > 0 || unchanged(row);
  let room = SHOWN - rows.filter(flagged).length;
  return rows.filter((row) => flagged(row) || room-- > 0);
}

export function OfferSheet({ count, today, lookId, request, reason, busyLabel, preview, save, onDone, onClose }: OfferSheetProps) {
  const id = useId();
  const [percent, setPercent] = useState('10');
  const [starts, setStarts] = useState(today);
  const [ends, setEnds] = useState('');
  const [token, setToken] = useState(() => crypto.randomUUID());
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const unsure = useRef(false);
  const ask = useRef(preview);
  useEffect(() => {
    ask.current = preview;
  });

  const parsed = parsePercent(percent);
  const basisPoints = parsed.ok && parsed.basisPoints >= 1 && parsed.basisPoints <= 9999 ? parsed.basisPoints : null;
  const startsOn = starts || today;
  const endsOn = ends || null;
  const badDates = endsOn !== null && endsOn < startsOn;
  const valid = basisPoints !== null && !badDates;
  const key = `${basisPoints} ${startsOn} ${endsOn} ${attempt}`;

  useEffect(() => {
    if (!valid) return;
    let left = false;
    const timer = window.setTimeout(() => {
      ask.current({ percentBasisPoints: basisPoints, startsOn, endsOn }).then(
        (result) => {
          if (!left) setFound(result.ok ? { key, rows: result.rows, tile: result.tile } : { key, error: result.message });
        },
        () => {
          if (!left) setFound({ key, error: 'Could not work out the prices.' });
        },
      );
    }, WAIT_MS);
    return () => {
      left = true;
      window.clearTimeout(timer);
    };
  }, [key, valid, basisPoints, startsOn, endsOn]);

  const current = valid && found?.key === key ? found : null;
  const rows = current && 'rows' in current ? current.rows : null;
  const tile = current && 'rows' in current ? current.tile : null;
  const sendable = rows?.some((row) => !row.refusal) ?? false;
  const replaced = rows?.filter((row) => row.replaces && !row.refusal).length ?? 0;
  const label = request
    ? 'Send offer for approval'
    : startsOn > today
      ? `Schedule offer for ${shortDay(startsOn)}`
      : `Start offer on ${products(count)}`;

  const sendingWords = busyLabel ?? (request ? 'Sending…' : 'Publishing…');

  /** A different offer is a different act: it gets its own token. */
  const typed = (set: (value: string) => void) => (event: { target: { value: string } }) => {
    set(event.target.value);
    setToken(crypto.randomUUID());
    setError(null);
  };

  async function send() {
    if (sending.current || !sendable || !rows || basisPoints === null) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    let result: Awaited<ReturnType<typeof save>> | null = null;
    try {
      result = await save({
        token,
        items: rows.map(({ productId, expectedVersion }) => ({ productId, expectedVersion })),
        offer: { percentBasisPoints: basisPoints, startsOn, endsOn },
      });
    } catch {
      // Said below.
    }
    // Outside the try: what the caller does with it is not a failed send.
    if (result?.ok) return onDone(result, startsOn);
    // No answer, or only a part answered: what is saved may differ from the list behind.
    unsure.current ||= !result || 'partial' in result;
    const problem = result ? result.message : 'No answer came, so it may or may not have gone through. Try again; nothing is sent twice.';
    sending.current = false;
    setBusy(false);
    setError(problem);
  }
  const close = () => {
    if (!sending.current) onClose(unsure.current);
  };

  return (
    <ModalSheet title={`Offer on ${products(count)}`} onClose={close} locked={busy}>
      <div className={styles.form}>
        <label htmlFor={`${id}-percent`}>Percent off</label>
        <input
          id={`${id}-percent`}
          className={styles.input}
          inputMode="decimal"
          value={percent}
          disabled={busy}
          aria-invalid={basisPoints === null || undefined}
          aria-describedby={basisPoints === null ? `${id}-bad-percent` : undefined}
          onChange={typed(setPercent)}
        />
        {basisPoints === null ? (
          <p id={`${id}-bad-percent`} className={styles.error}>
            {BAD_PERCENT}
          </p>
        ) : null}
        <label htmlFor={`${id}-starts`}>Starts</label>
        <input id={`${id}-starts`} className={styles.input} type="date" min={today} value={starts} disabled={busy} onChange={typed(setStarts)} />
        <label htmlFor={`${id}-ends`}>Ends (optional)</label>
        <input
          id={`${id}-ends`}
          className={styles.input}
          type="date"
          min={startsOn}
          value={ends}
          disabled={busy}
          aria-invalid={badDates || undefined}
          aria-describedby={badDates ? `${id}-bad-dates` : undefined}
          onChange={typed(setEnds)}
        />
        {badDates ? (
          <p id={`${id}-bad-dates`} className={styles.error}>
            Ends before it starts.
          </p>
        ) : null}
      </div>
      <p role="status">
        {busy ? <span className="argiva-visually-hidden">{sendingWords}</span> : valid && !current ? 'Working out the prices…' : null}
      </p>
      {current && 'error' in current ? (
        <>
          <p role="alert" className={styles.error}>
            {current.error}
          </p>
          <button type="button" className={styles.button} onClick={() => setAttempt((before) => before + 1)}>
            Try again
          </button>
        </>
      ) : null}
      {rows ? (
        <>
          <ul className={styles.list} aria-label="Preview">
            {shown(rows).map((row) => (
              <Line key={row.productId} row={row} />
            ))}
          </ul>
          {rows.length > shown(rows).length ? <p className={styles.quiet}>and {rows.length - shown(rows).length} more</p> : null}
          {replaced ? (
            <p className={styles.name}>
              {replaced === 1 ? '1 already has an offer. Its offer is replaced.' : `${replaced} already have an offer. Their offers are replaced.`}
            </p>
          ) : null}
        </>
      ) : null}
      {tile ? <ShopTile tile={tile} lookId={lookId} from={startsOn > today ? startsOn : null} unpublished="This offer is not published yet." /> : null}
      {reason ? <p className={styles.quiet}>{reason}</p> : null}
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={busy || !sendable || Boolean(reason)} onClick={() => void send()}>
          {busy ? sendingWords : label}
        </button>
        <button type="button" className={styles.button} disabled={busy} onClick={close}>
          Cancel
        </button>
      </div>
    </ModalSheet>
  );
}
