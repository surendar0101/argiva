import { Button } from '@argiva/ui';
import Link from 'next/link';
import type { ChangeRow } from '../../../lib/change-view';
import { ACTION_KIND, KIND_LABELS, type HistoryKind } from '../../../lib/history-kinds';
import { formatWhen } from '../../../lib/when';
import type { HistoryEntry } from '../../../server/admin/history';
import styles from '../admin.module.css';
import { LinkPending } from '../frame/waiting';
import { ChangeTable } from '../pricing/change-table';
import { describeEntry } from './describe';

/** What the address asked for, after the server has checked it. */
export interface ShownFilters {
  kind: string;
  person: string;
  from: string;
  to: string;
}

/** The filters, as a form that sends them in the address (no script needed). */
export function HistoryFilters({
  kinds,
  people,
  shown,
}: {
  kinds: readonly HistoryKind[];
  people: { id: string; name: string }[];
  shown: ShownFilters;
}) {
  return (
    <form className={styles.roleForm} method="get" role="search" aria-label="Filter the history">
      <div className={styles.field}>
        <label htmlFor="history-kind">What</label>
        <select id="history-kind" className={styles.input} name="kind" defaultValue={shown.kind}>
          <option value="">Everything</option>
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {KIND_LABELS[kind]}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.field}>
        <label htmlFor="history-person">Who</label>
        <select id="history-person" className={styles.input} name="person" defaultValue={shown.person}>
          <option value="">Everyone</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.field}>
        <label htmlFor="history-from">From (India time)</label>
        <input id="history-from" className={styles.input} type="date" name="from" defaultValue={shown.from} />
      </div>
      <div className={styles.field}>
        <label htmlFor="history-to">To (India time)</label>
        <input id="history-to" className={styles.input} type="date" name="to" defaultValue={shown.to} />
      </div>
      <Button type="submit" variant="outline">
        Show
      </Button>
    </form>
  );
}

const rowsOf = (changes: { label: string; from: string | null; to: string | null }[]): ChangeRow[] =>
  changes.map((change) => ({
    label: change.label,
    before: change.from,
    after: change.to,
    change: change.from === null && change.to === null ? null : change.from === null ? 'Added' : change.to === null ? 'Removed' : 'Changed',
  }));

/** The entries, newest first, and a link to the older ones. */
export function HistoryList({ entries, olderHref, filtered }: { entries: HistoryEntry[]; olderHref: string | null; filtered: boolean }) {
  if (entries.length === 0) {
    return <p>{filtered ? 'Nothing in the history matches.' : 'Nothing has been recorded yet.'}</p>;
  }
  return (
    <>
      <ol className={styles.people} aria-label="History, newest first">
        {entries.map((entry) => {
          const { sentence, changes } = describeEntry(entry);
          const kind = Object.hasOwn(ACTION_KIND, entry.action) ? ACTION_KIND[entry.action as keyof typeof ACTION_KIND] : null;
          return (
            <li key={entry.id} className={styles.card}>
              <p className={styles.historyMeta}>
                <time dateTime={entry.at.toISOString()}>{formatWhen(entry.at)}</time>
                {kind ? <span> · {KIND_LABELS[kind]}</span> : null}
              </p>
              <p className={styles.historySentence}>{sentence}</p>
              {changes.length > 0 ? <ChangeTable name={sentence} rows={rowsOf(changes)} /> : null}
            </li>
          );
        })}
      </ol>
      {olderHref ? (
        <p className={styles.links}>
          <Link href={olderHref} prefetch={false}>
            Older entries
            <LinkPending />
          </Link>
        </p>
      ) : null}
    </>
  );
}
