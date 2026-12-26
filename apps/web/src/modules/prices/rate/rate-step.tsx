/** Step 1: the new rates, and what to do when one changed meanwhile. */
import { formatRupees, parseRupees } from '../../../lib/rupees';
import type { RateClash } from '../../../server/admin/rate-change';
import type { SilverRate } from '../desk';
import { isBig } from './rows';
import styles from './rate.module.css';

/** A typed rate in paise, null when the box is empty, or why it cannot be read. */
export function readRate(text: string): number | string | null {
  if (!text.trim()) return null;
  const parsed = parseRupees(text);
  if (!parsed.ok) return parsed.message;
  return parsed.paise > 0 ? parsed.paise : 'Enter a rate above zero.';
}

function readBack(from: number, to: number): string {
  const change = to - from;
  if (!change) return 'No change';
  const percent = Math.round((Math.abs(change) / from) * 100);
  return `${change > 0 ? '+' : '−'}${formatRupees(Math.abs(change))}, ${percent}% ${change > 0 ? 'more' : 'less'}`;
}

export function RateStep({
  categories,
  typed,
  onType,
  clashes,
  onUse,
  onKeep,
  onNext,
  busy,
  offline,
  manager,
}: {
  categories: SilverRate[];
  typed: Record<string, string>;
  onType: (id: string, text: string) => void;
  clashes: RateClash[];
  onUse: (clash: RateClash) => void;
  onKeep: (clash: RateClash) => void;
  onNext: () => void;
  busy: boolean;
  offline: boolean;
  manager: boolean;
}) {
  const read = categories.map((category) => readRate(typed[category.id] ?? ''));
  const changed = categories.some((category, at) => typeof read[at] === 'number' && read[at] !== category.ratePaisePerGram);
  const unreadable = read.some((value) => typeof value === 'string');
  if (!categories.length) return <p>No silver types yet. Add one in Categories and charges.</p>;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onNext();
      }}
    >
      <p>Type only the rates that changed. No price changes until step 3.</p>
      {clashes.map((clash) => (
        <div key={clash.silverCategoryId} role="alert" className={styles.note}>
          {clash.rateChanged ? (
            <>
              <p>
                The rate for {clash.name} changed to {formatRupees(clash.ratePaisePerGram)} ({clash.by}). Look again.
              </p>
              <button type="button" className={styles.button} onClick={() => onUse(clash)}>
                Use {formatRupees(clash.ratePaisePerGram)}
              </button>
              {typeof readRate(typed[clash.silverCategoryId] ?? '') === 'number' ? (
                <button type="button" className={styles.button} onClick={() => onKeep(clash)}>
                  Keep my {formatRupees(readRate(typed[clash.silverCategoryId] ?? '') as number)}
                </button>
              ) : null}
            </>
          ) : (
            <>
              <p>{clash.name} was changed. Look again.</p>
              <button type="button" className={styles.button} onClick={() => onKeep(clash)}>
                OK
              </button>
            </>
          )}
        </div>
      ))}
      <ul className={styles.list}>
        {categories.map((category, at) => {
          const value = read[at];
          const id = `rate-${category.id}`;
          return (
            <li key={category.id} className={styles.rate}>
              <p>
                <strong>{category.name}</strong> <span>Rate now {formatRupees(category.ratePaisePerGram)}</span>
              </p>
              {manager && category.waitingPaise != null ? <p className={styles.flag}>{formatRupees(category.waitingPaise)} already waiting</p> : null}
              <label htmlFor={id}>New rate for {category.name}, ₹ per gram</label>
              <input
                id={id}
                className={styles.input}
                inputMode="decimal"
                autoComplete="off"
                value={typed[category.id] ?? ''}
                aria-invalid={typeof value === 'string' || undefined}
                onChange={(event) => onType(category.id, event.target.value)}
              />
              {typeof value === 'string' ? <p className={styles.warn}>{value}</p> : null}
              {typeof value === 'number' ? <p role="status">{readBack(category.ratePaisePerGram, value)}</p> : null}
              {typeof value === 'number' && isBig(category.ratePaisePerGram, value) ? (
                <p className={styles.warn}>Big change. Check it.</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {manager ? <p>Your rate is not saved. It goes to the Owner together with the prices it changes, as one request.</p> : null}
      <div className={styles.foot}>
        {offline ? <span>Needs a connection</span> : null}
        <button type="submit" className={styles.primary} disabled={busy || offline || unreadable || !changed || clashes.length > 0}>
          {busy ? 'Checking…' : 'Next: check prices'}
        </button>
      </div>
    </form>
  );
}
