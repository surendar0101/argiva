import type { CatalogProduct } from '../../lib/catalog';
import { ProductTile } from '../shop/product-tile';
import styles from './goes-well-with.module.css';

const MOST = 4;

/**
 * Other pieces from the same collection, under the buying part. A piece that can't be added still
 * shows (as "Sold out", with no +) because the tile decides that; nothing at all when there are none.
 */
export function GoesWellWith({ pieces }: { pieces: CatalogProduct[] }) {
  if (pieces.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="goes-well-with-heading">
      <h2 id="goes-well-with-heading" className={styles.heading}>
        Goes well with this
      </h2>
      <ul className={styles.grid}>
        {pieces.slice(0, MOST).map((piece) => (
          <li key={piece.id} className={styles.item}>
            <ProductTile product={piece} titleAs="h3" />
          </li>
        ))}
      </ul>
    </section>
  );
}
