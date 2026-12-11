'use client';

import { canAdd, generateCompositionLabel, type ShopOption } from '@argiva/domain';
import { formatWeight, Price, PurityBadge } from '@argiva/ui';
import { useState } from 'react';
import { useCart } from '../cart/cart-context';
import type { ProductDetail } from '../../lib/catalog';
import { thumbSrc } from '../../lib/shop-photos';
import { AskOnWhatsapp, productQuestion } from '../shop/ask-on-whatsapp';
import { StickyMobileCta } from './sticky-mobile-cta';
import { VariantSelector } from './variant-selector';
import styles from './product-detail-client.module.css';

const FINISH_LABELS = { plain: 'Plain', oxidised: 'Oxidised', rose_gold: 'Rose-gold finish' } as const;

/** The first size that can be bought, or else the first. */
const firstChoice = (options: readonly ShopOption[]): ShopOption | undefined => options.find(canAdd) ?? options[0];

export function ProductDetailClient({ product, whatsappNumber = null }: { product: ProductDetail; whatsappNumber?: string | null }) {
  const [selectedId, setSelectedId] = useState(firstChoice(product.options)?.id ?? '');
  const { addItem, openDrawer } = useCart();
  const selected = product.options.find((option) => option.id === selectedId) ?? firstChoice(product.options);
  const composition = generateCompositionLabel({
    purity: product.purity,
    purityVerified: product.purityVerified,
    finish: product.finish,
  });
  const canAddToCart = selected !== undefined && canAdd(selected);
  const soldOut = selected !== undefined && selected.maxQuantity === 0;

  function addSelected() {
    if (!selected || selected.pricePaise === null || selected.maxQuantity <= 0) return;
    addItem({
      variantId: selected.id,
      productName: product.name,
      variantName: selected.label,
      pricePaise: selected.pricePaise,
      quantity: 1,
      imageUrl: product.photo ? thumbSrc(product.photo) : '',
      maxQuantity: selected.maxQuantity,
    });
    openDrawer();
  }

  return (
    <section className={styles.details} aria-label={`${product.name} details`}>
      <PurityBadge label={composition} tone={product.purity === '92.5' && product.purityVerified ? 'sterling' : 'alloy'} />
      <h1 className={styles.title}>{product.name}</h1>
      {selected && selected.pricePaise !== null ? (
        <p className={styles.price}>
          {selected.wasPaise !== null && (
            <s className={styles.was}>
              <span className={styles.hidden}>Was </span>
              <Price paise={selected.wasPaise} size="lg" />
            </s>
          )}
          <Price paise={selected.pricePaise} size="lg" />
        </p>
      ) : selected ? (
        <p className={styles.priceUnavailable} role="status">
          Price unavailable
        </p>
      ) : null}
      {selected ? (
        <>
          <dl className={styles.facts}>
            {selected.weightCentigrams !== null && (
              <div><dt>Weight</dt><dd>{formatWeight(selected.weightCentigrams / 100)}</dd></div>
            )}
            <div><dt>Finish</dt><dd>{FINISH_LABELS[product.finish]}</dd></div>
            {product.dimensions && (
              <div><dt>Dimensions</dt><dd>{product.dimensions}</dd></div>
            )}
            <div><dt>Availability</dt><dd>{selected.maxQuantity > 0 ? 'In stock' : 'Sold out'}</dd></div>
            {product.soldAsPair && <div><dt>Sold as</dt><dd>Pair</dd></div>}
          </dl>
          <VariantSelector options={product.options} selectedId={selected.id} onChange={setSelectedId} />
        </>
      ) : (
        <p className={styles.priceUnavailable} role="status">
          No sizes are available right now.
        </p>
      )}
      <AskOnWhatsapp number={whatsappNumber} message={productQuestion(product.name, product.slug.toUpperCase())} />
      <StickyMobileCta
        pricePaise={selected?.pricePaise ?? null}
        disabled={!canAddToCart}
        label={soldOut ? 'Sold out' : 'Add to Cart'}
        onAddToCart={addSelected}
      />
    </section>
  );
}
