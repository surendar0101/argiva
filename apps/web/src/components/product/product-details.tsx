import Link from 'next/link';
import type { ReactNode } from 'react';
import { generateCompositionLabel, type ShopOption } from '@argiva/domain';
import { formatWeight } from '@argiva/ui';
import type { ProductDetail } from '../../lib/catalog';
import { productCopy } from '../../product-copy';
import styles from './product-details.module.css';

function Block({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className={styles.block} open={open}>
      <summary className={styles.summary}>{title}</summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}

/** What's in it, size guide, care, returns, packing. Native details: the text is in the server HTML. */
export function ProductDetails({ product, chosen }: { product: ProductDetail; chosen: ShopOption | null }) {
  const composition = generateCompositionLabel({
    purity: product.purity,
    purityVerified: product.purityVerified,
    finish: product.finish,
  });
  const weight = chosen?.weightCentigrams ?? product.weightCentigrams;
  const alloy = product.purityVerified && (product.purity === '80' || product.purity === '60');
  // One row per distinct label; sold-out options stay listed once.
  const sizeRows = product.options
    .filter((o) => o.weightCentigrams !== null && o.weightCentigrams > 0)
    .filter((o, index, all) => all.findIndex((other) => other.label === o.label) === index);
  const showGuide = sizeRows.length > 0 || Boolean(product.dimensions);

  return (
    <div className={styles.details}>
      <Block title="What's in it" open>
        <p>{composition}</p>
        {alloy && <p>{productCopy.restOfMetals(product.purity)}</p>}
        {weight !== null && weight > 0 && (
          // Finish and dimensions are shown beside the sizes and in the size guide, so they are not repeated here.
          <dl className={styles.facts}>
            <dt>Weight</dt>
            <dd>{formatWeight(weight / 100)}</dd>
          </dl>
        )}
        {product.description.trim() !== '' && (
          <>
            <h2 className={styles.subheading}>About this piece</h2>
            <p>{product.description}</p>
          </>
        )}
      </Block>
      {showGuide && (
        <Block title="Size guide">
          {sizeRows.length > 0 && (
            <dl className={styles.facts}>
              {sizeRows.map((o) => {
                const grams = formatWeight((o.weightCentigrams ?? 0) / 100);
                // A piece's label already ends in its weight (compared without the no-break space).
                const plain = (text: string) => text.replace(/\s/g, '');
                return (
                  <div key={o.id} className={styles.row}>
                    <dt>{o.label}</dt>
                    {!plain(o.label).endsWith(plain(grams)) && <dd>{grams}</dd>}
                  </div>
                );
              })}
            </dl>
          )}
          {product.dimensions && <p>{product.dimensions}</p>}
        </Block>
      )}
      <Block title="Care">
        {product.careInstructions ? (
          <p>{product.careInstructions}</p>
        ) : (
          <>
            <ul className={styles.list}>
              {productCopy.careDefault.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p>{productCopy.tarnishNote}</p>
          </>
        )}
      </Block>
      <Block title="Returns">
        {product.returnEligibility ? (
          <p>{product.returnEligibility}</p>
        ) : (
          <>
            <p>{productCopy.damaged}</p>
            <p>{productCopy.noPreferenceReturns}</p>
          </>
        )}
        <Link className={styles.link} href="/policies/returns">
          Read the full returns policy
        </Link>
      </Block>
      <Block title="Packing video">
        <p>{productCopy.packingVideo}</p>
      </Block>
    </div>
  );
}
