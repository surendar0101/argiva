/** What the confirm sheet of a rate change says before the one tap. */
import { plural } from '../../../components/admin/prices/price-cells';
import { MAX_PUBLISH } from '../../../components/admin/prices/types';
import { formatRupees } from '../../../lib/rupees';
import type { ProposedRate } from '../../../server/admin/rate-change';
import type { SilverRate } from '../desk';
import { BIG, changeOf, inChip, toPublish, type RowView } from './rows';
import styles from './rate.module.css';

export function publishLines({
  views,
  manager,
  proposed,
  categories,
  stranded,
  onShowBig,
}: {
  views: RowView[];
  manager: boolean;
  proposed: ProposedRate[];
  categories: SilverRate[];
  /** Said when this send would leave prices already sent without their rate. */
  stranded: string | null;
  onShowBig: () => void;
}) {
  const sending = toPublish(views);
  const count = sending.length;
  const up = sending.filter((view) => changeOf(view) > 0).length;
  const down = sending.filter((view) => changeOf(view) < 0).length;
  const direction =
    up && down ? `${up} go up and ${down} go down.` : up ? plural(up, 'price goes up.', 'prices go up.') : down ? plural(down, 'price goes down.', 'prices go down.') : null;
  const named = proposed.map((rate) => ({
    name: categories.find((category) => category.id === rate.silverCategoryId)?.name ?? 'a silver type',
    rate: formatRupees(rate.ratePaisePerGram),
  }));
  const hand = views.filter((view) => view.row.handSet && (!view.ticked || view.unchanged)).length;
  const waiting = sending.filter((view) => view.row.waitingRequest).length;
  const big = sending.filter((view) => inChip(view, 'big', new Set())).length;
  const lines = [
    manager ? `Nothing changes until the Owner approves ${count === 1 ? 'it' : 'them'}.` : null,
    manager ? direction : `${direction ?? ''} Customers see ${count === 1 ? 'it' : 'them'} at once.`.trim(),
    named.length ? `Your new rate goes with them: ${named.map(({ name, rate }) => `${name} to ${rate}`).join(', ')}.` : null,
    stranded,
    // The server replaces a waiting rate without a word, so it is said here.
    named.length ? `Any rate change already waiting for ${named.map(({ name }) => name).join(', ')} is replaced by this one.` : null,
    hand ? `${plural(hand, 'typed by hand is', 'typed by hand are')} left as ${hand === 1 ? 'it is' : 'they are'}.` : null,
    waiting ? `${plural(waiting, 'waiting request', 'waiting requests')} will be replaced.` : null,
    big ? (
      <>
        {plural(big, 'price changes', 'prices change')} by more than {BIG * 100}%.{' '}
        <button type="button" className={styles.link} onClick={onShowBig}>
          Show
        </button>
      </>
    ) : null,
    count > MAX_PUBLISH ? `${count} prices go in batches of ${MAX_PUBLISH} at most.` : null,
  ];
  return lines.filter(Boolean);
}
