import type { CatalogProduct } from '../../lib/catalog';
import { TapLink } from '../layout/tap-link';
import { ProductTile } from '../shop/product-tile';
import shared from './home.module.css';
import styles from './new-pieces.module.css';

/** The newest pieces on a sky that turns to day. Absent when there is nothing to show. */
export function NewPieces({ products }: { products: CatalogProduct[] }) {
  if (products.length === 0) return null;
  return (
    <section className={`${shared.section} ${styles.new}`} id="new" aria-labelledby="new-title">
      <div className={shared.inner}>
        <div className={styles.head}>
          <h2 id="new-title" className={shared.h2}>
            Find your everyday silver.
          </h2>
          <TapLink href="/shop" className={`${shared.link} ${styles.all}`}>
            Shop all
          </TapLink>
        </div>
        <ul className={styles.rail}>
          {products.map((product) => (
            <li key={product.id}>
              <ProductTile product={product} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
