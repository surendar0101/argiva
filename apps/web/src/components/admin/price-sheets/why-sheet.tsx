'use client';

/** "why?": the sums behind one price, and the product's tile as the shop would show it. */
import type { ThemeId } from '@argiva/design-tokens';
import { useEffect, useState } from 'react';
import type { PricingResult } from '../../../lib/refusal-messages';
import { formatPercent, formatRupees } from '../../../lib/rupees';
import type { WhyPrice } from '../../../server/admin/why-price';
import { ModalSheet } from '../frame/more-sheet';
import styles from './price-sheets.module.css';
import { ShopTile } from './shop-tile';
import { shortDay } from './words';

type Loaded = { why: WhyPrice } | { error: string } | null;

function Row({ label, detail, paise, strong }: { label: string; detail?: string; paise: number; strong?: boolean }) {
  return (
    <div className={styles.row} data-strong={strong ? '' : undefined}>
      <span>
        <span>{label}</span>
        {detail ? <span className={styles.detail}>{detail}</span> : null}
      </span>
      <span className={styles.amount}>{formatRupees(paise)}</span>
    </div>
  );
}

function Sums({ why, typedPaise }: { why: WhyPrice; typedPaise: number | undefined }) {
  const { lines, totalPaise, roundedPaise, gstPaise, finalPaise, typed, was, offer } = why;
  // A figure a person typed was not rounded from the sum.
  const theirs = !lines.length || (roundedPaise !== totalPaise && (roundedPaise === typed?.paise || roundedPaise === typedPaise));
  const percent = offer?.percentBasisPoints == null ? '' : ` (${formatPercent(offer.percentBasisPoints)} off)`;
  return (
    <>
      <div>
        {lines.map((line, at) => (
          <Row key={at} {...line} />
        ))}
        {lines.length ? <Row label="Total" paise={totalPaise} strong /> : null}
        <Row label={theirs ? 'Your price' : 'Rounded'} paise={roundedPaise} strong={gstPaise === null} />
        {gstPaise === null || finalPaise === null ? null : (
          <>
            <Row label="GST" paise={gstPaise} />
            <Row label="Customer pays" paise={finalPaise} strong />
          </>
        )}
      </div>
      {was && was.finalPaise !== finalPaise ? (
        <p className={styles.quiet}>
          Was {formatRupees(was.finalPaise)}
          {was.ratePaisePerGram === null ? '' : ` when silver was ${formatRupees(was.ratePaisePerGram)} a gram`}.
        </p>
      ) : null}
      {typed ? (
        <p>
          Typed by hand: {formatRupees(typed.paise)}
          {typed.at ? ` on ${shortDay(typed.at)}` : ''}
          {typed.by ? ` (${typed.by})` : ''}.
        </p>
      ) : null}
      {offer ? (
        <p>
          With the offer{percent}, customers pay {formatRupees(offer.finalPaise)}.
        </p>
      ) : null}
    </>
  );
}

export function WhySheet({
  load,
  lookId,
  onClose,
  name,
  typedPaise,
}: {
  load: () => Promise<PricingResult<{ why: WhyPrice }>>;
  /** The shop's look, for the tile. */
  lookId: ThemeId;
  onClose: () => void;
  /** "Toe ring, Size 12". */
  name?: string | undefined;
  /** A price before GST typed on screen and not saved yet. */
  typedPaise?: number | undefined;
}) {
  // What the sheet opened with: a function made anew on each drawing does not load again.
  const [ask] = useState(() => load);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>(null);
  useEffect(() => {
    let left = false;
    ask().then(
      (result) => {
        if (!left) setLoaded(result.ok ? { why: result.why } : { error: result.message });
      },
      () => {
        if (!left) setLoaded({ error: 'Could not load the sums.' });
      },
    );
    return () => {
      left = true;
    };
  }, [ask, attempt]);

  const why = loaded && 'why' in loaded ? loaded.why : null;
  const price = why && !why.problem ? (why.finalPaise ?? why.roundedPaise) : null;
  // Nothing is left to publish when the price shown is the one already in use.
  const inUse = why?.was != null && why.was.finalPaise === price;
  const later = why?.offer && !why.offer.running ? why.offer.startsOn : null;

  return (
    <ModalSheet title={price === null ? 'Why this price?' : `Why ${formatRupees(price)}?`} onClose={onClose}>
      {name ? <p className={styles.name}>{name}</p> : null}
      {loaded === null ? <p role="status">Working it out…</p> : null}
      {loaded && 'error' in loaded ? (
        <>
          <p role="alert" className={styles.error}>
            {loaded.error}
          </p>
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              setLoaded(null);
              setAttempt((before) => before + 1);
            }}
          >
            Try again
          </button>
        </>
      ) : null}
      {why?.problem ? <p>{why.problem}</p> : why ? <Sums why={why} typedPaise={typedPaise} /> : null}
      {why?.tile && !why.problem ? <ShopTile tile={why.tile} lookId={lookId} from={later} unpublished={inUse ? null : 'This price is not published yet.'} /> : null}
    </ModalSheet>
  );
}
