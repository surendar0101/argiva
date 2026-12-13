import { generateCompositionLabel, priceForDisplay, type ShopOption } from '@argiva/domain';
import { formatWeight, Price, PurityBadge } from '@argiva/ui';
import type { ProductDetail } from '../../lib/catalog';
import styles from './product-summary.module.css';

/** Name, price, silver and weight, together. Draws only; the rules are in the domain package. */
export function ProductSummary({ product, chosen }: { product: ProductDetail; chosen: ShopOption | null }) {
  const composition = generateCompositionLabel({
    purity: product.purity,
    purityVerified: product.purityVerified,
    finish: product.finish,
  });
  const price = priceForDisplay(product.options, chosen);
  // The chosen size's weight, else the one the whole piece shares (null when sizes differ).
  const weight = chosen?.weightCentigrams ?? product.weightCentigrams;

  return (
    <div className={styles.summary} role="group" aria-label={`${product.name} summary`}>
      <h1 className={styles.title}>{product.name}</h1>
      {price ? (
        <p className={styles.price}>
          {price.wasPaise !== null && (
            <s className={styles.was}>
              <span className={styles.hidden}>Was </span>
              <Price paise={price.wasPaise} size="lg" />
            </s>
          )}
          {price.from && <span className={styles.from}>From </span>}
          <Price paise={price.paise} size="lg" />
        </p>
      ) : (
        <p className={styles.unavailable} role="status">
          Price unavailable
        </p>
      )}
      <PurityBadge label={composition} tone={product.purity === '92.5' && product.purityVerified ? 'sterling' : 'alloy'} />
      {weight !== null && weight > 0 && <p className={styles.weight}>{formatWeight(weight / 100)}</p>}
    </div>
  );
}
