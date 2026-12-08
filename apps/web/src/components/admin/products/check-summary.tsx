/** Step 4's summary, as both the real screen and the practice one show it. */
import { generateCompositionLabel } from '@argiva/domain';
import { missingForPublish } from '../../../lib/product-checklist';
import { PIECE_STATE_LABELS, sizeName } from '../../../lib/product-labels';
import type { ProductView } from '../../../server/admin/product-reads';
import styles from '../admin.module.css';
import { priceText } from './price-views';

export function CheckSummary({ product }: { product: ProductView }) {
  const missing = missingForPublish(product);
  const counts = Object.entries(PIECE_STATE_LABELS)
    .map(([state, label]) => [label, product.pieces.filter((piece) => piece.state === state).length] as const)
    .filter(([, count]) => count > 0);
  return (
    <>
      <h2>What is entered</h2>
      <p>
        Label customers will see: <strong>{generateCompositionLabel(product.composition)}</strong>
      </p>
      {product.sizes.length === 0 ? <p>No sizes yet.</p> : null}
      <ul className={styles.charges}>
        {product.sizes.map((size) => (
          <li key={size.id}>
            {sizeName(size.label)}
            {product.tracking === 'count' ? `: ${size.quantity} in stock, ${priceText(size.price)}` : ''}
          </li>
        ))}
      </ul>
      {product.tracking === 'piece' ? (
        <p>
          Pieces: {counts.length ? counts.map(([label, count]) => `${count} ${label.toLowerCase()}`).join(', ') : 'none yet'}.
        </p>
      ) : null}
      <h2>Still missing before publishing</h2>
      <ul className={styles.charges}>
        {missing.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p>Publishing arrives with photos. Until then the product stays a draft.</p>
      <p>Shoppers will not see it until stage 4, when the shop switches to these products.</p>
    </>
  );
}
