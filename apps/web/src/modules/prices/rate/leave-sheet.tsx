/** Asked before a rate change is left with something not yet sent. */
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import type { Leaving } from '../../../components/admin/price-sheets/leave-guard';
import { plural } from '../../../components/admin/prices/price-cells';
import styles from './rate.module.css';

export function LeaveSheet({
  count,
  rate,
  manager,
  leaving,
  onSend,
  onLeave,
}: {
  /** Ticked prices not published. */
  count: number;
  /** A rate is typed or proposed. */
  rate: boolean;
  manager: boolean;
  leaving: Leaving;
  onSend: () => void;
  onLeave: () => void;
}) {
  const title = count
    ? `${plural(count, 'price', 'prices')} not ${manager ? 'sent' : 'published'}.`
    : rate
      ? 'Your new rate is not saved.'
      : 'Your ticks are not kept.';
  return (
    <ModalSheet title={title} onClose={leaving.stay}>
      {count ? <p>{manager ? 'They have not been sent for approval.' : 'Customers still see the old prices.'}</p> : null}
      <div className={styles.chips}>
        {count ? (
          <button
            type="button"
            className={styles.primary}
            onClick={() => {
              leaving.stay();
              onSend();
            }}
          >
            {manager ? 'Send now' : 'Publish now'}
          </button>
        ) : null}
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            // Left first: forgetting the work draws the page again.
            leaving.leave();
            onLeave();
          }}
        >
          Leave without {manager ? 'sending' : 'publishing'}
        </button>
        <button type="button" className={styles.button} onClick={leaving.stay}>
          Stay
        </button>
      </div>
    </ModalSheet>
  );
}
