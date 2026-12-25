/** What is typed and saved only by a button, asked about before something goes on without it (spec 2.11). */
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import type { Drafts } from './drafts';
import styles from './page.module.css';

type Typed = ReturnType<Drafts['count']>;

export function typedTitle({ rows, prices, photos, words }: Omit<Typed, 'any'>): string {
  const mixed = words > 0 || (photos > 0 && rows + prices > 0) || (rows > 0 && prices > 0);
  const thing = mixed ? 'Change' : photos ? 'Photo' : rows ? 'Row' : 'Price';
  const count = mixed ? photos + words + rows + prices : photos || rows || prices;
  return count <= 1 ? `${thing} not saved` : `${count} ${thing.toLowerCase()}s not saved`;
}

export function TypedSheet({
  count,
  lead,
  save,
  goOn,
  onStay,
}: {
  count: Typed;
  lead: string;
  save?: (() => void) | undefined;
  goOn: { words: string; run: () => void };
  onStay: () => void;
}) {
  return (
    <ModalSheet title={typedTitle(count)} onClose={onStay}>
      <p className={styles.lead}>{lead}</p>
      <div className={styles.sheetActions}>
        {save ? (
          <button type="button" className={styles.primary} onClick={save}>
            {count.rows || count.words ? 'Save changes' : 'Save prices'}
          </button>
        ) : null}
        <button type="button" className={styles.button} onClick={goOn.run}>
          {goOn.words}
        </button>
        <button type="button" className={save ? styles.button : styles.primary} onClick={onStay}>
          Stay
        </button>
      </div>
    </ModalSheet>
  );
}
