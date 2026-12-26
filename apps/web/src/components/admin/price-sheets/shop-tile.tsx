/** The product's tile in the shop's colours, inside a sheet: a picture, with no link and no +. */
import type { ThemeId } from '@argiva/design-tokens';
import type { TileFacts } from '../../../server/admin/why-price';
import { ProductTile } from '../../shop/product-tile';
import styles from './price-sheets.module.css';
import { shortDay } from './words';

export function ShopTile({
  tile,
  lookId,
  from,
  unpublished,
}: {
  tile: TileFacts;
  lookId: ThemeId;
  /** The day an offer still to come starts, 'YYYY-MM-DD'. */
  from: string | null;
  /** Said when the tile shows something the shop does not show yet. */
  unpublished?: string | null | undefined;
}) {
  const status = from ? `Offer from ${shortDay(from)}.` : unpublished;
  return (
    <section className={styles.how}>
      <h3>How customers will see it</h3>
      <div className={styles.shop} data-theme={lookId}>
        <ProductTile product={tile} still eager />
      </div>
      {status ? <p className={styles.quiet}>{status}</p> : null}
    </section>
  );
}
