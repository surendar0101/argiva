'use client';

/**
 * Change many: the prices a person typed, raised or lowered together, or typed again row by row.
 * It asks only the desk, so Practice can show the same screen.
 */
import type { ThemeId } from '@argiva/design-tokens';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { LeaveGuard } from '../../../components/admin/price-sheets/leave-guard';
import { ConfirmSheet } from '../../../components/admin/price-sheets/confirm-sheet';
import { WhySheet } from '../../../components/admin/price-sheets/why-sheet';
import { Filters, matches, NO_FILTER } from '../../../components/admin/prices/filters';
import { Amount, differenceInWords, plural } from '../../../components/admin/prices/price-cells';
import { formatRupees } from '../../../lib/rupees';
import { keyOf, MAX_PUBLISH, type CategoryChoice } from '../../../components/admin/prices/types';
import admin from '../../../components/admin/admin.module.css';
import type { PriceDesk } from '../desk';
import { LeaveSheet } from '../leave-sheet';
import { Outcome } from '../outcome';
import { saidIn } from '../send';
import styles from '../rate/rate.module.css';
import { BIG, isBig } from '../rate/rows';
import { useOffline } from '../../../components/admin/use-offline';
import { readBack, readChange, toPublish, viewOf, type RowView } from './rows';
import { useMany, type From } from './use-many';
import { usePublish } from './use-publish';

const bigChange = ({ row, outcome }: RowView) => outcome?.kind === 'ready' && isBig(row.now.finalPaise, outcome.result.finalPaise);

function fromLines({ products, prices, workedOut, unpriced }: From): string[] {
  return [
    `From Products: ${plural(products, 'product', 'products')}, ${plural(prices, 'price', 'prices')}.`,
    workedOut
      ? `${plural(workedOut, 'works out its price', 'work out their price')} from the weight. Change ${workedOut === 1 ? 'its' : 'their'} rate in Rate change.`
      : '',
    unpriced > 0 ? `${plural(unpriced, 'has', 'have')} no price to change.` : '',
  ].filter(Boolean);
}

export function ChangeMany({
  desk,
  lookId,
  shopCategories,
  fallback,
}: {
  desk: PriceDesk;
  lookId: ThemeId;
  shopCategories: CategoryChoice[];
  fallback?: (() => void) | undefined;
}) {
  const id = useId();
  const router = useRouter();
  const offline = useOffline();
  const manager = desk.role === 'manager';
  const many = useMany(desk);
  const { data, failed, ticks, typed, amount, unit, down, from } = many;
  const [filter, setFilter] = useState(NO_FILTER);
  /** "Show" narrows the list to the big changes, or to the rows left out. */
  const [only, setOnly] = useState<'big' | 'left' | null>(null);
  const publish = usePublish(desk, many, () => setOnly(null));
  const [why, setWhy] = useState<RowView | null>(null);

  const rows = data?.rows ?? null;
  const gstOn = data?.gst.enabled ?? false;
  const change = readChange(amount, unit, down);
  const views = data && rows ? rows.map((row) => viewOf(row, ticks, typed, change, data.rounding, data.gst)) : [];
  const sending = toPublish(views);
  const count = sending.length;
  const read = data && rows ? readBack(views, change, data.rounding, gstOn) : null;
  const zero = views.filter((view) => view.outcome?.kind === 'zero').length;
  const against = views.filter((view) => view.outcome?.kind === 'against').length;
  const refused = views.filter((view) => view.outcome?.kind === 'problem').length;
  const leftOut = new Set((publish.result?.skipped ?? []).map((skipped) => keyOf(skipped.target)));
  const shown = views.filter(
    (view) => matches(filter, view.row) && (only === null || (only === 'big' ? bigChange(view) : leftOut.has(view.key))),
  );
  const hidden = sending.filter((view) => !shown.some((other) => other.key === view.key)).length;
  const used = shopCategories.filter((category) => rows?.some((row) => row.shopCategoryId === category.id));

  const tickShown = (on: boolean) =>
    many.setTicks((all) => ({ ...all, ...Object.fromEntries(shown.map(({ key }) => [key, on])) }));

  const { asking, progress } = publish;
  const job = asking?.job ?? null;
  const total = job?.total ?? count;
  // After a part has gone through, the button names only what is still to go.
  const left = job ? job.total - job.sent : count;
  const label = manager ? `Send ${left} for approval` : `Publish ${plural(left, 'price', 'prices')}`;
  const busyVerb = manager ? 'Sending' : 'Publishing';

  function sheetLines(sheet: NonNullable<typeof asking>) {
    const frozen = toPublish(sheet.views);
    const n = frozen.length;
    const up = frozen.filter(({ row, outcome }) => outcome.result.finalPaise > row.now.finalPaise).length;
    const lower = frozen.filter(({ row, outcome }) => outcome.result.finalPaise < row.now.finalPaise).length;
    const direction =
      up && lower ? `${up} go up and ${lower} go down.` : up ? plural(up, 'price goes up.', 'prices go up.') : lower ? plural(lower, 'price goes down.', 'prices go down.') : '';
    const byHand = frozen.filter((view) => view.outcome.typed).length;
    const waiting = frozen.filter((view) => view.row.waitingRequest).length;
    const big = frozen.filter(bigChange).length;
    return [
      manager ? `Nothing changes until the Owner approves ${n === 1 ? 'it' : 'them'}.` : null,
      manager ? direction : `${direction} Customers see ${n === 1 ? 'it' : 'them'} at once.`.trim(),
      sheet.change,
      byHand ? `${plural(byHand, 'price is', 'prices are')} as you typed.` : null,
      waiting ? `${plural(waiting, 'waiting request', 'waiting requests')} will be replaced.` : null,
      big ? (
        <>
          {plural(big, 'price changes', 'prices change')} by more than {BIG * 100}%.{' '}
          <button
            type="button"
            className={styles.link}
            onClick={() => {
              publish.close();
              setFilter(NO_FILTER);
              setOnly('big');
            }}
          >
            Show
          </button>
        </>
      ) : null,
      n > MAX_PUBLISH ? `${n} prices go in batches of ${MAX_PUBLISH} at most.` : null,
    ].filter(Boolean);
  }

  return (
    <>
      <p>Raise or lower many prices you typed, or type a new price into a row.{gstOn ? ' Changes and typed prices are before GST.' : ''}</p>
      {rows?.length ? (
        <div className={styles.chips}>
          <div className={styles.chips} role="group" aria-label="Raise or lower">
            {[false, true].map((lower) => (
              <button key={String(lower)} type="button" className={styles.button} aria-pressed={down === lower} onClick={() => many.setDown(lower)}>
                {lower ? 'Lower' : 'Raise'}
              </button>
            ))}
          </div>
          <div className={admin.field}>
            <label htmlFor={`${id}-amount`}>Amount</label>
            <input
              id={`${id}-amount`}
              className={admin.input}
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              aria-invalid={change.error ? true : undefined}
              aria-describedby={change.error ? `${id}-error` : undefined}
              onChange={(event) => many.setAmount(event.target.value)}
            />
          </div>
          <div className={styles.chips} role="group" aria-label="Rupees or percent">
            {(['rupees', 'percent'] as const).map((value) => (
              <button key={value} type="button" className={styles.button} aria-pressed={unit === value} onClick={() => many.setUnit(value)}>
                {value === 'rupees' ? '₹' : '%'}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {change.error ? (
        <p id={`${id}-error`} className={admin.error} role="alert">
          {change.error}
        </p>
      ) : null}
      {/* The one status line of this screen. */}
      <div role="status">
        {!rows && !failed ? <p>Loading…</p> : null}
        {publish.result ? (
          <Outcome
            {...publish.result}
            text={saidIn(desk.space, publish.result.text)}
            quiet
            onShow={() => {
              setFilter(NO_FILTER);
              setOnly('left');
            }}
          />
        ) : null}
        {many.notice ? <p className={styles.note}>{saidIn(desk.space, many.notice)}</p> : null}
        {read ? <p>{read}</p> : null}
      </div>
      {failed ? (
        <div role="alert" className={styles.note}>
          <p>{failed}</p>
          <button type="button" className={styles.button} onClick={() => void many.load()}>
            Try again
          </button>
        </div>
      ) : null}
      {from && rows ? fromLines(from).map((line) => <p key={line}>{line}</p>) : null}
      {zero ? <p>{plural(zero, 'is', 'are')} left out: price would be {formatRupees(0)} or less.</p> : null}
      {against ? <p>{plural(against, 'is', 'are')} left out: rounding would move the price the other way.</p> : null}
      {refused ? <p>{plural(refused, 'is', 'are')} left out. The reason is on the row.</p> : null}
      {rows?.length === 0 ? <p>No typed prices to change yet.</p> : null}
      {rows?.length ? (
        <>
          <Filters filter={filter} onChange={setFilter} shopCategories={used} />
          <div className={styles.chips}>
            <button type="button" className={styles.button} onClick={() => tickShown(true)}>
              Tick all shown
            </button>
            <button type="button" className={styles.button} onClick={() => tickShown(false)}>
              Untick all shown
            </button>
            {only ? (
              <button type="button" className={styles.button} onClick={() => setOnly(null)}>
                Show all prices
              </button>
            ) : null}
          </div>
          {hidden ? <p>{plural(hidden, 'ticked price is', 'ticked prices are')} not shown here. Ticks are kept.</p> : null}
          {shown.length ? null : <p>No price matches the filters.</p>}
          <ul className={styles.list}>
            {shown.map((view) => {
              const { row, key, ticked, outcome } = view;
              const name = `${row.productName}, ${row.label}`;
              return (
                <li key={key} className={styles.row}>
                  <label className={styles.tick}>
                    <input
                      type="checkbox"
                      aria-label={`Tick ${name}`}
                      checked={ticked}
                      onChange={(event) => many.setTicks((all) => ({ ...all, [key]: event.target.checked }))}
                    />
                  </label>
                  <div className={styles.middle}>
                    <p>
                      <strong>{name}</strong> <span>{row.productCode}</span>
                    </p>
                    <p>
                      <Amount finalPaise={row.now.finalPaise} beforeGstPaise={row.now.beforeGstPaise} gstOn={gstOn} />
                      {outcome?.kind === 'ready' ? (
                        <>
                          {' '}
                          → <Amount finalPaise={outcome.result.finalPaise} beforeGstPaise={outcome.beforeGstPaise} gstOn={gstOn} />{' '}
                          <span>{differenceInWords(row.now.finalPaise, outcome.result.finalPaise)}</span>
                        </>
                      ) : null}
                    </p>
                    {outcome?.kind === 'ready' && outcome.typed ? <p className={styles.flag}>Typed</p> : null}
                    {outcome?.kind === 'unchanged' ? <p>{outcome.rounded ? 'No change after rounding.' : 'No change'}</p> : null}
                    {outcome?.kind === 'against' ? (
                      <p className={styles.warn}>Rounding would {down ? 'raise' : 'lower'} this price.</p>
                    ) : null}
                    {outcome?.kind === 'zero' ? <p className={styles.warn}>Price would be {formatRupees(0)} or less.</p> : null}
                    {outcome?.kind === 'problem' ? <p className={styles.warn}>{outcome.message}</p> : null}
                    {bigChange(view) ? <p className={styles.warn}>Big change. Check it.</p> : null}
                    {row.waitingRequest ? <p className={styles.flag}>Waiting for the Owner</p> : null}
                    <div className={admin.field}>
                      <label htmlFor={`${id}-${key}`}>
                        New price<span className="argiva-visually-hidden"> for {name},</span> in rupees{gstOn ? ', before GST' : ''}
                      </label>
                      <input
                        id={`${id}-${key}`}
                        className={admin.input}
                        inputMode="decimal"
                        autoComplete="off"
                        value={typed[key] ?? ''}
                        onChange={(event) => {
                          const text = event.target.value;
                          many.setTyped((all) => ({ ...all, [key]: text }));
                          // Typing a price chooses the row.
                          if (text.trim()) many.setTicks((all) => ({ ...all, [key]: true }));
                        }}
                      />
                    </div>
                  </div>
                  <button type="button" className={styles.link} aria-label={`why? ${name}`} onClick={() => setWhy(view)}>
                    why?
                  </button>
                </li>
              );
            })}
          </ul>
          <div className={styles.foot}>
            <span>{count} to change</span>
            {offline ? <span>Needs a connection</span> : null}
            <button type="button" className={styles.primary} disabled={offline || !count} onClick={() => publish.open(views, read)}>
              {manager ? `Send ${count} for approval` : `Publish ${plural(count, 'price', 'prices')}`}
            </button>
          </div>
        </>
      ) : null}
      {job ? (
        <ConfirmSheet
          title={manager ? `Send ${plural(total, 'price', 'prices')} for approval?` : `Publish ${plural(total, 'price', 'prices')}?`}
          lines={sheetLines(asking!)}
          action={label}
          busyLabel={progress ? `${busyVerb} ${progress} of ${job.total}…` : `${busyVerb}…`}
          reason={offline ? 'Needs a connection.' : null}
          onConfirm={(token) => publish.confirm(job, token)}
          onClose={publish.close}
        />
      ) : null}
      {why ? (
        <WhySheet
          name={`${why.row.productName}, ${why.row.label}`}
          lookId={lookId}
          load={() =>
            desk.why({ target: why.row.target, ...(why.outcome?.kind === 'ready' ? { typedPricePaise: why.outcome.beforeGstPaise } : {}) })
          }
          {...(why.outcome?.kind === 'ready' ? { typedPaise: why.outcome.beforeGstPaise } : { published: true })}
          onClose={() => setWhy(null)}
        />
      ) : null}
      <LeaveGuard
        atRisk={() =>
          Object.entries(typed).some(([key, text]) => ticks[key] && text.trim()) || (Boolean(amount.trim()) && Object.values(ticks).some(Boolean))
        }
        fallback={fallback ?? (() => router.push('/admin'))}
        snapshot={() => ({ count, rate: false })}
      >
        {(asked, leaving) => (
          <LeaveSheet
            {...asked}
            manager={manager}
            leaving={leaving}
            onSend={() => publish.open(views, read)}
            onLeave={() => {
              many.setTicks({});
              many.setTyped({});
              many.setAmount('');
              many.setFrom(null);
            }}
          />
        )}
      </LeaveGuard>
    </>
  );
}
