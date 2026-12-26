/** What the last publish did, naming every price that was left out. */
import { keyOf } from '../../../components/admin/prices/types';
import type { Skipped } from './send';
import styles from './rate.module.css';

export function Outcome({ text, skipped, onShow }: { text: string; skipped: Skipped[]; onShow: () => void }) {
  return (
    <div role="status" className={styles.note}>
      {text ? <p>{text}</p> : null}
      {skipped.length ? (
        <>
          <ul>
            {skipped.map((row) => (
              <li key={keyOf(row.target)}>
                {row.name}: {row.message}
              </li>
            ))}
          </ul>
          <button type="button" className={styles.button} onClick={onShow}>
            Show
          </button>
        </>
      ) : null}
    </div>
  );
}
