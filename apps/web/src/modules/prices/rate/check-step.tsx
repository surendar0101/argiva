/** Step 2: the review list, with a tick for each price. Filtering never changes a tick. */
import { useState } from 'react';
import { Filters, matches, NO_FILTER } from '../../../components/admin/prices/filters';
import { Amount, differenceInWords, plural } from '../../../components/admin/prices/price-cells';
import type { CategoryChoice } from '../../../components/admin/prices/types';
import { formatRupees } from '../../../lib/rupees';
import { inChip, isBig, toPublish, changeOf, type Chip, type Choice, type RowView } from './rows';
import styles from './rate.module.css';

const CHIPS: [Chip, string][] = [
  ['all', 'All'],
  ['up', 'Going up'],
  ['down', 'Going down'],
  ['hand', 'Typed by hand'],
  ['wait', 'Waiting'],
  ['cant', 'Can’t work out'],
  ['big', 'Big change'],
  ['stale', 'Changed meanwhile'],
];

/** How many are ticked, and by how much their prices move. */
function ticksLine(views: RowView[]): string {
  const changes = toPublish(views).map(changeOf);
  const sizes = changes.filter(Boolean).map(Math.abs);
  const count = `${changes.length} ticked`;
  if (!sizes.length) return count;
  const low = Math.min(...sizes);
  const high = Math.max(...sizes);
  const up = changes.some((change) => change > 0);
  const down = changes.some((change) => change < 0);
  const range = low === high ? formatRupees(low) : `${formatRupees(low)} to ${formatRupees(high)}`;
  return `${count} · ${range} ${up && down ? 'change' : up ? 'more' : 'less'}`;
}

export function CheckStep({
  views,
  gstOn,
  chip,
  onChip,
  stale,
  onTick,
  onChoice,
  onWhy,
  onNext,
  nextLabel,
  offline,
  shopCategories,
  silverCategories,
}: {
  views: RowView[];
  gstOn: boolean;
  chip: Chip;
  onChip: (chip: Chip) => void;
  stale: ReadonlySet<string>;
  onTick: (view: RowView, on: boolean) => void;
  onChoice: (view: RowView, choice: Choice) => void;
  onWhy: (view: RowView) => void;
  onNext: () => void;
  nextLabel: string;
  offline: boolean;
  shopCategories: CategoryChoice[];
  silverCategories: CategoryChoice[];
}) {
  const [filter, setFilter] = useState(NO_FILTER);
  const shown = views.filter((view) => matches(filter, view.row) && inChip(view, chip, stale));
  const count = toPublish(views).length;
  const hidden = toPublish(views).filter((view) => !shown.includes(view)).length;
  if (!views.length) return <p>Every price matches. Nothing to check.</p>;
  return (
    <>
      <Filters filter={filter} onChange={setFilter} shopCategories={shopCategories} silverCategories={silverCategories} />
      <div className={styles.chips} role="group" aria-label="Show">
        {CHIPS.map(([name, label]) => {
          const found = views.filter((view) => inChip(view, name, stale)).length;
          if (name !== 'all' && !found && chip !== name) return null;
          return (
            <button key={name} type="button" className={styles.button} aria-pressed={chip === name} onClick={() => onChip(name)}>
              {label} {found}
            </button>
          );
        })}
      </div>
      {hidden ? <p>{plural(hidden, 'ticked price is', 'ticked prices are')} not shown here. Ticks are kept.</p> : null}
      {shown.length ? null : <p>Nothing here.</p>}
      <ul className={styles.list}>
        {shown.map((view) => {
          const { row, key, result, ticked, choice } = view;
          const name = `${row.productName}, ${row.label}`;
          return (
            <li key={key} className={styles.row}>
              <label className={styles.tick}>
                <input
                  type="checkbox"
                  aria-label={`Tick ${name}`}
                  checked={ticked}
                  disabled={!result.ok}
                  onChange={(event) => onTick(view, event.target.checked)}
                />
              </label>
              <div className={styles.middle}>
                <p>
                  <strong>{name}</strong> <span>{row.productCode}</span>
                </p>
                {result.ok ? (
                  <p>
                    <Amount finalPaise={row.now.finalPaise} beforeGstPaise={row.now.beforeGstPaise} gstOn={gstOn} /> →{' '}
                    <Amount finalPaise={result.finalPaise} beforeGstPaise={result.chosenPaise} gstOn={gstOn} />{' '}
                    <span>{differenceInWords(row.now.finalPaise, result.finalPaise)}</span>
                  </p>
                ) : (
                  <p>
                    {result.detail} The price stays {formatRupees(row.now.finalPaise)}.
                  </p>
                )}
                {result.ok && isBig(row.now.finalPaise, result.finalPaise) ? <p className={styles.warn}>Big change. Check it.</p> : null}
                {row.handSet ? <p className={styles.flag}>Typed by hand</p> : null}
                {row.waitingRequest ? <p className={styles.flag}>Waiting for the Owner</p> : null}
                {stale.has(key) ? <p className={styles.flag}>Changed meanwhile</p> : null}
                {row.handSet ? (
                  <div className={styles.chips} role="group" aria-label={`Typed by hand: choose for ${name}`}>
                    {(
                      [
                        ['keep', 'Keep my price'],
                        ['calculated', 'Use worked-out price'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={styles.button}
                        aria-pressed={choice === value}
                        disabled={value === 'keep' && !row.kept?.ok}
                        onClick={() => onChoice(view, value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <button type="button" className={styles.link} aria-label={`why? ${name}`} onClick={() => onWhy(view)}>
                why?
              </button>
            </li>
          );
        })}
      </ul>
      <div className={styles.foot}>
        <span role="status">{ticksLine(views)}</span>
        {offline ? <span>Needs a connection</span> : null}
        <button type="button" className={styles.primary} disabled={offline || !count} onClick={onNext}>
          {nextLabel}
        </button>
      </div>
    </>
  );
}
