import type { ChangeRow } from '../../../lib/change-view';
import styles from '../admin.module.css';

/**
 * Old and new values side by side. On a phone each row stacks; the roles are written out so that it
 * is still read as a table then.
 */
export function ChangeTable({ name, rows }: { name: string; rows: ChangeRow[] }) {
  const value = (text: string | null) => (
    <span className={text === null ? styles.nothing : styles.value}>{text ?? 'Nothing'}</span>
  );
  return (
    <table className={styles.changes} role="table">
      <caption className="argiva-visually-hidden">Old and new values for {name}</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            What
          </th>
          <th scope="col" role="columnheader">
            Old
          </th>
          <th scope="col" role="columnheader">
            New
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((row, index) => (
          <tr key={index} role="row" data-changed={row.change ? true : undefined}>
            <th scope="row" role="rowheader">
              {row.label}{' '}
              {row.change ? <strong className={styles.changed}>{row.change}</strong> : null}
            </th>
            <td role="cell">
              <span className={styles.cellLabel} aria-hidden="true">
                Old
              </span>
              {value(row.before)}
            </td>
            <td role="cell">
              <span className={styles.cellLabel} aria-hidden="true">
                New
              </span>
              {value(row.after)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
