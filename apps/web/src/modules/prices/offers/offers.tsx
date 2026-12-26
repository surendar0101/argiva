'use client';

/**
 * The Offers part: every offer on a product, size or piece, and ending them. Offers are started from
 * the Products list and the product page.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { LinkPending } from '../../../components/admin/frame/waiting';
import { EndOfferSheet, type EndItem, type Ended } from '../../../components/admin/price-sheets/end-offer-sheet';
import { shortDay } from '../../../components/admin/price-sheets/words';
import { formatPercent, formatRupees } from '../../../lib/rupees';
import type { OfferListRow } from '../../../server/admin/bulk-offers';
import type { PriceDesk } from '../desk';
import type { PriceLink } from '../screen';
import { saidIn } from '../send';
import styles from '../rate/rate.module.css';
import { useOffline } from '../../../components/admin/use-offline';

type State = OfferListRow['state'];
const CHIPS: [State, string][] = [
  ['running', 'Running'],
  ['upcoming', 'Upcoming'],
  ['ended', 'Ended'],
];

type Loaded = { rows: OfferListRow[]; newWaiting: number } | { error: string } | null;

const keyOf = ({ target }: OfferListRow) => `${target.type}:${target.id}`;
const nameOf = (row: OfferListRow) => (row.target.type === 'product' ? row.name : `${row.name}, ${row.label}`);
/** The rows being ended, with what ending each does, judged against every offer on the list. */
function toEnd(these: OfferListRow[], all: OfferListRow[]): EndItem[] {
  const ending = new Set(these.map(keyOf));
  return these.map((row) => {
    const covered =
      row.target.type !== 'product' ||
      all.some((other) => other.productId === row.productId && other.state === 'running' && !ending.has(keyOf(other)));
    return {
      target: row.target,
      expectedVersion: row.version,
      productId: row.productId,
      name: nameOf(row),
      effect: row.state === 'upcoming' ? 'not_started' : covered ? 'covered' : 'full',
      waiting: row.waiting,
    };
  });
}

function amount({ offer }: OfferListRow) {
  return offer.percentBasisPoints == null
    ? `Offer price ${formatRupees(offer.priceBeforeGstPaise!)} before GST`
    : `${formatPercent(offer.percentBasisPoints)} off`;
}

function dates({ offer: { startsOn, endsOn } }: OfferListRow) {
  const from = startsOn ? `from ${shortDay(startsOn)}` : '';
  if (!endsOn) return from ? `${from}, no end date` : 'no end date';
  return from ? `${from} to ${shortDay(endsOn)}` : `until ${shortDay(endsOn)}`;
}

function stateWords({ state, offer }: OfferListRow) {
  if (state === 'running') return 'Running';
  return state === 'upcoming' ? `Starts ${shortDay(offer.startsOn!)}` : `Ended ${shortDay(offer.endsOn!)}`;
}

export function Offers({ desk, link: Anchor = Link }: { desk: PriceDesk; link?: PriceLink | undefined }) {
  const offline = useOffline();
  const [loaded, setLoaded] = useState<Loaded>(null);
  const [chip, setChip] = useState<State>('running');
  const [ticks, setTicks] = useState<ReadonlySet<string>>(new Set());
  /** The offers being ended, as they were when asked. */
  const [ending, setEnding] = useState<EndItem[] | null>(null);
  const [outcome, setOutcome] = useState<Ended | null>(null);

  const read = useCallback(
    () =>
      desk.offers().then(
        (answer) => setLoaded(answer.ok ? { rows: answer.rows, newWaiting: answer.newWaiting } : { error: answer.message }),
        () => setLoaded({ error: 'Could not load the offers.' }),
      ),
    [desk],
  );
  useEffect(() => {
    void read();
  }, [read]);
  /** Drops the list first: one that could not be read again must not be acted on. */
  function load() {
    setLoaded(null);
    setTicks(new Set());
    void read();
  }

  const rows = loaded && 'rows' in loaded ? loaded.rows : null;
  const open = rows?.filter((row) => row.state === chip) ?? [];
  const endable = chip === 'ended' ? [] : open;
  const ticked = endable.filter((row) => ticks.has(keyOf(row)));
  const waiting = rows && loaded && 'rows' in loaded ? loaded.newWaiting : 0;

  function ask(these: OfferListRow[]) {
    setOutcome(null);
    setEnding(toEnd(these, rows ?? []));
  }
  function finished(ended: Ended | null) {
    setEnding(null);
    if (!ended) return;
    setOutcome(ended);
    load();
  }

  return (
    <>
      <p>
        Offers on products are a percent off every size and piece. Put products on offer from the Products list: tick them, then Put on
        offer. An offer on one size or piece is made on the product page.
      </p>
      <div role="status">
        {outcome ? (
          <div className={styles.note}>
            <p>{saidIn(desk.space, outcome.text)}</p>
            {outcome.skipped.length ? (
              <ul>
                {outcome.skipped.map((row) => (
                  <li key={`${row.target.type}:${row.target.id}`}>
                    {row.name}: {row.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {loaded === null ? <p>Loading offers…</p> : null}
      </div>
      {loaded && 'error' in loaded ? (
        <>
          <p role="alert">{loaded.error}</p>
          <button type="button" className={styles.button} onClick={load}>
            Try again
          </button>
        </>
      ) : null}
      {rows ? (
        <>
          {waiting ? <p>{waiting === 1 ? '1 new offer waits for approval.' : `${waiting} new offers wait for approval.`}</p> : null}
          <div className={styles.chips} role="group" aria-label="Offers">
            {CHIPS.map(([state, label]) => (
              <button
                key={state}
                type="button"
                className={styles.button}
                aria-pressed={chip === state}
                onClick={() => {
                  setChip(state);
                  setTicks(new Set());
                }}
              >
                {label} {rows.filter((row) => row.state === state).length}
              </button>
            ))}
          </div>
          {offline && endable.length ? <p>Needs a connection.</p> : null}
          {open.length ? (
            <ul className={styles.list}>
              {open.map((row) => (
                <li key={keyOf(row)} className={styles.row}>
                  {chip === 'ended' ? null : (
                    <label className={styles.tick}>
                      <input
                        type="checkbox"
                        aria-label={`Tick ${nameOf(row)}`}
                        checked={ticks.has(keyOf(row))}
                        onChange={(event) => {
                          const next = new Set(ticks);
                          if (event.target.checked) next.add(keyOf(row));
                          else next.delete(keyOf(row));
                          setTicks(next);
                        }}
                      />
                    </label>
                  )}
                  <div className={styles.middle}>
                    <p>{row.name}</p>
                    <p>
                      {row.code} · {row.label} · {amount(row)}
                    </p>
                    <p>{dates(row)}</p>
                    <p>
                      <strong>{stateWords(row)}</strong>
                      {row.waiting ? ' · A change waits for approval' : ''}
                    </p>
                  </div>
                  {chip === 'ended' ? null : (
                    <button
                      type="button"
                      className={styles.button}
                      aria-label={`End offer on ${nameOf(row)}`}
                      disabled={offline}
                      onClick={() => ask([row])}
                    >
                      End offer
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>No {chip} offers.</p>
          )}
          {chip === 'ended' ? <p>Offers that reach their end date stay here for 30 days.</p> : null}
          <div className={styles.chips}>
            {endable.length > 1 ? (
              <button type="button" className={styles.button} onClick={() => setTicks(new Set(endable.map(keyOf)))}>
                Tick all
              </button>
            ) : null}
            {ticked.length ? (
              <button type="button" className={styles.primary} disabled={offline} onClick={() => ask(ticked)}>
                End {ticked.length === 1 ? '1 offer' : `${ticked.length} offers`}
              </button>
            ) : null}
            <Anchor href="/admin/products" className={styles.button}>
              Pick products
              <LinkPending />
            </Anchor>
          </div>
        </>
      ) : null}
      {ending ? (
        <EndOfferSheet
          items={ending}
          request={desk.role === 'manager'}
          reason={offline ? 'Needs a connection.' : null}
          save={desk.saveOffers}
          onDone={finished}
          onClose={finished}
        />
      ) : null}
    </>
  );
}
