'use client';

import type { PriceResult } from '@argiva/pricing';
import { Button } from '@argiva/ui';
import { useMemo, useState } from 'react';
import styles from '../admin.module.css';
import { Filters, matches, NO_FILTER } from './filters';
import { Amount, differenceInWords, plural, Worked } from './price-cells';
import own from './prices.module.css';
import { PublishPanel, useAfterPublished, type Publishable } from './publish-panel';
import { keyOf, type CategoryChoice, type PublishAction, type PublishMode, type ReviewRowView } from './types';

type Choice = 'keep' | 'calculated';

/** The price a row would get with the choice made. */
function chosenResult(row: ReviewRowView, choice: Choice): PriceResult {
  return row.handSet && choice === 'keep' && row.kept ? row.kept : row.calculated;
}

/** A typed price is kept when it can be worked out, unless the person says otherwise. */
const defaultChoice = (row: ReviewRowView): Choice => (row.handSet && row.kept?.ok ? 'keep' : 'calculated');

/**
 * The saved prices that are out of date: price now, new price, difference, and a tick for each.
 * Filtering never changes a tick. The action and the rows come in as props, so practice can use this
 * with a local action.
 */
export function ReviewTable({
  rows,
  action,
  shopCategories,
  silverCategories,
  gstOn,
  mode,
}: {
  rows: ReviewRowView[];
  action: PublishAction;
  shopCategories: CategoryChoice[];
  silverCategories: CategoryChoice[];
  gstOn: boolean;
  mode: PublishMode;
}) {
  // Only what the person changed is kept; everything else follows the row's own starting point. A row
  // that is gone after publishing simply no longer counts.
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [filter, setFilter] = useState(NO_FILTER);

  const views = useMemo(
    () =>
      rows.map((row) => {
        const key = keyOf(row.target);
        const choice = choices[key] ?? defaultChoice(row);
        const result = chosenResult(row, choice);
        // A price that cannot be worked out can never be ticked.
        const ticked = result.ok && (ticks[key] ?? row.selected);
        return { row, key, choice, result, ticked };
      }),
    [rows, ticks, choices],
  );
  const shown = views.filter(({ row }) => matches(filter, row));
  const tickedViews = views.filter((view) => view.ticked);
  const hidden = tickedViews.length - tickedViews.filter(({ row }) => matches(filter, row)).length;

  const items: Publishable[] = tickedViews.map(({ row, choice, result }) => {
    const finalPaise = result.ok ? result.finalPaise : 0;
    const keeping = row.handSet && choice === 'keep';
    return {
      send: {
        target: row.target,
        expectedVersion: row.expectedVersion,
        expectedFinalPaise: finalPaise,
        ...(keeping ? { typedPricePaise: row.now.beforeGstPaise } : {}),
      },
      replacesTyped: row.handSet && choice === 'calculated',
      changePaise: finalPaise - row.now.finalPaise,
      replacesWaiting: row.waitingRequest,
    };
  });

  // A row that was sent is unticked, and stays so even if the list would tick it again by itself.
  const publish = useAfterPublished(action, (sent) =>
    setTicks((all) => ({ ...all, ...Object.fromEntries(sent.map(({ target }) => [keyOf(target), false])) })),
  );

  const tickShown = (on: boolean) =>
    setTicks((all) => ({ ...all, ...Object.fromEntries(shown.filter(({ result }) => result.ok).map(({ key }) => [key, on])) }));

  const empty = rows.length === 0;
  // One return for both, so the panel (and the answer to the last publish) stays when nothing is left.
  return (
    <div className={styles.form}>
      {empty ? null : <Filters filter={filter} onChange={setFilter} shopCategories={shopCategories} silverCategories={silverCategories} />}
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
      {hidden > 0 ? (
        <p className={styles.hint}>
          {plural(hidden, 'ticked price is', 'ticked prices are')} hidden by the filters. {hidden === 1 ? 'It stays' : 'They stay'} ticked.
        </p>
      ) : null}
      {empty ? (
        <p>Every price is up to date.</p>
      ) : shown.length === 0 ? (
        <p>No price matches the filters.</p>
      ) : (
        <table className={own.table}>
          <caption>Prices that are out of date</caption>
          <thead>
            <tr>
              <th scope="col">Tick</th>
              <th scope="col">Product</th>
              <th scope="col">Now</th>
              <th scope="col">New</th>
              <th scope="col">Difference</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ row, key, choice, result, ticked }) => {
              const name = `${row.productName}, ${row.label}`;
              return (
                <tr key={key} data-ticked={ticked || undefined}>
                  <td>
                    <label className={own.tick}>
                      <input
                        type="checkbox"
                        aria-label={`Tick ${name}`}
                        checked={ticked}
                        disabled={!result.ok}
                        onChange={(event) => setTicks((all) => ({ ...all, [key]: event.target.checked }))}
                      />
                    </label>
                  </td>
                  <th scope="row">
                    <strong>{row.productName}</strong> <span className={own.small}>{row.productCode}</span>
                    <span className={own.amount}>{row.label}</span>
                    {row.handSet ? <span className={own.badge}>Typed price</span> : null}
                    {row.waitingRequest ? <span className={own.badge}>Waiting for the Owner</span> : null}
                    {row.handSet ? (
                      <fieldset className={own.choices}>
                        <legend className="argiva-visually-hidden">Which price to use for {name}</legend>
                        {(
                          [
                            ['keep', 'Keep my price'],
                            ['calculated', 'Use calculated price'],
                          ] as const
                        ).map(([value, text]) => (
                          <label key={value} className={own.choice}>
                            <input
                              type="radio"
                              name={`choice-${key}`}
                              checked={choice === value}
                              disabled={value === 'keep' && !row.kept?.ok}
                              onChange={() => setChoices((all) => ({ ...all, [key]: value }))}
                            />
                            <span>{text}</span>
                          </label>
                        ))}
                      </fieldset>
                    ) : null}
                  </th>
                  <td className={own.cell} data-testid="now">
                    <span className={own.label}>Now</span>
                    <span>
                      <Amount finalPaise={row.now.finalPaise} beforeGstPaise={row.now.beforeGstPaise} gstOn={gstOn} />
                    </span>
                  </td>
                  <td className={own.cell} data-testid="new">
                    <span className={own.label}>New</span>
                    <span>
                      <Worked result={result} gstOn={gstOn} />
                    </span>
                  </td>
                  <td className={own.cell} data-testid="difference">
                    <span className={own.label}>Difference</span>
                    <span>{result.ok ? differenceInWords(row.now.finalPaise, result.finalPaise) : '—'}</span>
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
