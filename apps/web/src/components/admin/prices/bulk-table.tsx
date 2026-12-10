'use client';

import { adjustPrice, type PriceAdjustment } from '@argiva/domain';
import { calculatePrice, type GstSetting, type PriceResult, type RoundingRule } from '@argiva/pricing';
import { Button } from '@argiva/ui';
import { useId, useState } from 'react';
import { MESSAGES } from '../../../lib/refusal-messages';
import { typedPriceSchema } from '../../../lib/product-schema';
import { parsePercent, parseRupees } from '../../../lib/rupees';
import styles from '../admin.module.css';
import { Filters, matches, NO_FILTER } from './filters';
import { Amount, differenceInWords, plural, Worked } from './price-cells';
import own from './prices.module.css';
import { PublishPanel, useAfterPublished, type Publishable } from './publish-panel';
import { keyOf, type CategoryChoice, type PieceRateRowView, type PublishAction, type PublishMode } from './types';

type Outcome =
  | { kind: 'none' }
  | { kind: 'problem'; message: string }
  | { kind: 'unchanged' }
  | { kind: 'ready'; beforeGstPaise: number; result: Extract<PriceResult, { ok: true }> };

interface Change {
  /** What the "Change by" boxes say, or why they cannot be read; null when they are empty. */
  adjustment: PriceAdjustment | { error: string } | null;
  down: boolean;
}

/** The new price of one row, worked out here as the server will: the customer's final price. */
function outcomeFor(
  row: PieceRateRowView,
  typedText: string,
  change: Change,
  rounding: RoundingRule,
  gst: GstSetting,
): Outcome {
  let beforeGstPaise: number;
  const typed = typedText.trim();
  if (typed) {
    const read = parseRupees(typed);
    if (!read.ok) return { kind: 'problem', message: read.message };
    if (!typedPriceSchema.safeParse(read.paise).success) return { kind: 'problem', message: MESSAGES.invalid_price };
    beforeGstPaise = read.paise;
  } else {
    if (!change.adjustment || 'error' in change.adjustment) return { kind: 'none' };
    const next = adjustPrice(row.now.beforeGstPaise, change.adjustment, rounding);
    if (next === null) {
      return { kind: 'problem', message: change.down ? 'This change would make the price zero or less.' : 'This change would make the price too large.' };
    }
    beforeGstPaise = next;
  }
  const result = calculatePrice({ method: 'piece_rate', typedPricePaise: beforeGstPaise, rounding, gst });
  if (!result.ok) return { kind: 'problem', message: result.detail };
  if (beforeGstPaise === row.now.beforeGstPaise && result.finalPaise === row.now.finalPaise) return { kind: 'unchanged' };
  return { kind: 'ready', beforeGstPaise, result };
}

/** What "Change by" asks for, read exactly as typed. */
function readChange(amount: string, unit: 'rupees' | 'percent', direction: 'up' | 'down'): Change {
  const down = direction === 'down';
  if (!amount.trim()) return { adjustment: null, down };
  const sign = down ? -1 : 1;
  if (unit === 'rupees') {
    const read = parseRupees(amount);
    return { adjustment: read.ok ? { kind: 'amount', paise: sign * read.paise } : { error: read.message }, down };
  }
  const read = parsePercent(amount);
  return { adjustment: read.ok ? { kind: 'percent', basisPoints: sign * read.basisPoints } : { error: read.message }, down };
}

/**
 * Prices of piece-rate products, changed together: tick rows, then raise or lower them by rupees or a
 * percentage, or type a price into a row. The new price, as the customer will pay it, shows before
 * anything is published. The action and rows come in as props, so practice can use this with a local
 * action.
 */
export function BulkTable({
  rows,
  action,
  shopCategories,
  rounding,
  gst,
  mode,
}: {
  rows: PieceRateRowView[];
  action: PublishAction;
  shopCategories: CategoryChoice[];
  rounding: RoundingRule;
  gst: GstSetting;
  mode: PublishMode;
}) {
  const id = useId();
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<'rupees' | 'percent'>('rupees');
  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const [filter, setFilter] = useState(NO_FILTER);

  const change = readChange(amount, unit, direction);
  const amountError = change.adjustment && 'error' in change.adjustment ? change.adjustment.error : null;
  const gstOn = gst.enabled;

  const views = rows.map((row) => {
    const key = keyOf(row.target);
    const ticked = ticks[key] ?? false;
    return { row, key, ticked, outcome: ticked ? outcomeFor(row, typed[key] ?? '', change, rounding, gst) : null };
  });
  const shown = views.filter(({ row }) => matches(filter, row));
  const tickedViews = views.filter((view) => view.ticked);
  const hidden = tickedViews.length - tickedViews.filter(({ row }) => matches(filter, row)).length;
  const refused = tickedViews.filter(({ outcome }) => outcome?.kind === 'problem').length;

  const items: Publishable[] = [];
  for (const { row, outcome } of tickedViews) {
    if (outcome?.kind !== 'ready') continue;
    items.push({
      send: { target: row.target, expectedVersion: row.expectedVersion, expectedFinalPaise: outcome.result.finalPaise, typedPricePaise: outcome.beforeGstPaise },
      replacesTyped: false,
      changePaise: outcome.result.finalPaise - row.now.finalPaise,
      replacesWaiting: row.waitingRequest,
    });
  }

  // A row that was sent is unticked and its typed price cleared; the amount goes when nothing ticked is left.
  const publish = useAfterPublished(action, (sent) => {
    const gone = new Set(sent.map(({ target }) => keyOf(target)));
    setTicks((all) => ({ ...all, ...Object.fromEntries([...gone].map((key) => [key, false])) }));
    setTyped((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !gone.has(key))));
    if (!tickedViews.some(({ key }) => !gone.has(key))) setAmount('');
  });

  const tickShown = (on: boolean) => setTicks((all) => ({ ...all, ...Object.fromEntries(shown.map(({ key }) => [key, on])) }));

  const empty = rows.length === 0;
  // One return for both, so the panel (and the answer to the last publish) stays when nothing is left.
  return (
    <div className={styles.form}>
      {empty ? null : <Filters filter={filter} onChange={setFilter} shopCategories={shopCategories} />}
      {empty ? null : (
        <fieldset className={own.change}>
          <legend>Change the ticked prices by</legend>
          <div className={own.row}>
            <div className={styles.field}>
              <label htmlFor={`${id}-amount`}>Amount</label>
              <input
                id={`${id}-amount`}
                className={styles.input}
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                aria-invalid={amountError ? true : undefined}
                aria-describedby={amountError ? `${id}-error` : undefined}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor={`${id}-unit`}>In</label>
              <select id={`${id}-unit`} className={styles.input} value={unit} onChange={(event) => setUnit(event.target.value as typeof unit)}>
                <option value="rupees">Rupees</option>
                <option value="percent">Percent</option>
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor={`${id}-direction`}>Direction</label>
              <select
                id={`${id}-direction`}
                className={styles.input}
                value={direction}
                onChange={(event) => setDirection(event.target.value as typeof direction)}
              >
                <option value="up">Raise the price</option>
                <option value="down">Lower the price</option>
              </select>
            </div>
          </div>
          {amountError ? (
            <p id={`${id}-error`} className={styles.error} role="alert">
              {amountError}
            </p>
          ) : null}
          <p className={styles.hint}>
            {unit === 'percent' ? 'A percentage change follows your rounding rule. ' : ''}A price typed into a row is used for that row instead.
            {gstOn ? ' Changes and typed prices are before GST.' : ''}
          </p>
        </fieldset>
      )}
      {empty ? null : (
        <div className={own.tools}>
          <Button variant="outline" onClick={() => tickShown(true)}>
            Tick all shown
          </Button>
          <Button variant="outline" onClick={() => tickShown(false)}>
            Untick all shown
          </Button>
        </div>
      )}
      <PublishPanel items={items} mode={mode} action={publish} showButton={!empty} />
      {refused > 0 ? (
        <p className={styles.hint}>{plural(refused, 'ticked price cannot be changed and is', 'ticked prices cannot be changed and are')} left out.</p>
      ) : null}
      {hidden > 0 ? (
        <p className={styles.hint}>
          {plural(hidden, 'ticked price is', 'ticked prices are')} hidden by the filters. {hidden === 1 ? 'It stays' : 'They stay'} ticked.
        </p>
      ) : null}
      {empty ? (
        <p>No piece-rate prices to change yet.</p>
      ) : shown.length === 0 ? (
        <p>No price matches the filters.</p>
      ) : (
        <table className={own.table}>
          <caption>Prices that can be changed together</caption>
          <thead>
            <tr>
              <th scope="col">Tick</th>
              <th scope="col">Product</th>
              <th scope="col">Now</th>
              <th scope="col">Type a price</th>
              <th scope="col">New</th>
              <th scope="col">Difference</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ row, key, ticked, outcome }) => {
              const name = `${row.productName}, ${row.label}`;
              const inputId = `${id}-${key}`;
              return (
                <tr key={key} data-ticked={ticked || undefined}>
                  <td>
                    <label className={own.tick}>
                      <input
                        type="checkbox"
                        aria-label={`Tick ${name}`}
                        checked={ticked}
                        onChange={(event) => setTicks((all) => ({ ...all, [key]: event.target.checked }))}
                      />
                    </label>
                  </td>
                  <th scope="row">
                    <strong>{row.productName}</strong> <span className={own.small}>{row.productCode}</span>
                    <span className={own.amount}>{row.label}</span>
                  </th>
                  <td className={own.cell} data-testid="now">
                    <span className={own.label}>Now</span>
                    <span>
                      <Amount finalPaise={row.now.finalPaise} beforeGstPaise={row.now.beforeGstPaise} gstOn={gstOn} />
                    </span>
                  </td>
                  <td className={own.cell}>
                    <label htmlFor={inputId} className={own.fieldLabel}>
                      New price<span className="argiva-visually-hidden"> for {name}</span> in rupees{gstOn ? ', before GST' : ''}
                    </label>
                    <input
                      id={inputId}
                      className={styles.input}
                      inputMode="decimal"
                      autoComplete="off"
                      value={typed[key] ?? ''}
                      onChange={(event) => {
                        const text = event.target.value;
                        setTyped((all) => ({ ...all, [key]: text }));
                        // Typing a price chooses the row.
                        if (text.trim()) setTicks((all) => ({ ...all, [key]: true }));
                      }}
                    />
                  </td>
                  <td className={own.cell} data-testid="new">
                    <span className={own.label}>New</span>
                    <span>
                      {outcome?.kind === 'ready' ? (
                        <Worked result={outcome.result} gstOn={gstOn} />
                      ) : outcome?.kind === 'problem' ? (
                        <span className={own.why}>{outcome.message}</span>
                      ) : outcome?.kind === 'unchanged' ? (
                        'No change'
                      ) : outcome?.kind === 'none' ? (
                        <span className={own.small}>Choose a change above, or type a price</span>
                      ) : (
                        '—'
                      )}
                    </span>
                  </td>
                  <td className={own.cell} data-testid="difference">
                    <span className={own.label}>Difference</span>
                    <span>{outcome?.kind === 'ready' ? differenceInWords(row.now.finalPaise, outcome.result.finalPaise) : '—'}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
