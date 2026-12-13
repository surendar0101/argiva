'use client';

import { buyBarState, canAdd, chooseLabel, onlyOneLikeThis, priceForDisplay, startingChoice, type ShopOption } from '@argiva/domain';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ProductDetail } from '../../lib/catalog';
import { thumbSrc } from '../../lib/shop-photos';
import { AskOnWhatsapp, productQuestion } from '../shop/ask-on-whatsapp';
import { SizeSheet } from '../shop/size-sheet';
import { useAddToBag } from '../shop/use-add-to-bag';
import { ProductDetails } from './product-details';
import { ProductSummary } from './product-summary';
import { StickyMobileCta } from './sticky-mobile-cta';
import { VariantSelector } from './variant-selector';
import styles from './product-detail-client.module.css';

const FINISH_LABELS = { plain: 'Plain', oxidised: 'Oxidised', rose_gold: 'Rose-gold finish' } as const;

/**
 * The buying half of the page. It owns the chosen size, so the summary, the bar and the details (which
 * show the chosen size's weight) all read one choice. The photos come in as `gallery` (drawn on the
 * server) and sit in the left column; the details are client-drawn but still in the server HTML.
 */
export function ProductDetailClient({
  product,
  whatsappNumber = null,
  gallery = null,
}: {
  product: ProductDetail;
  whatsappNumber?: string | null;
  gallery?: ReactNode;
}) {
  const { options } = product;
  const [selectedId, setSelectedId] = useState<string | null>(startingChoice(options)?.id ?? null);
  const [choosing, setChoosing] = useState(false);
  const add = useAddToBag({
    slug: product.slug,
    name: product.name,
    imageUrl: product.photo ? thumbSrc(product.photo) : '',
  });
  const buyBar = useRef<HTMLDivElement>(null);
  const returnFocus = useRef(false);
  // The sheet closes in its own cleanup, which runs before this effect: only then can focus go back to the bar.
  useEffect(() => {
    if (!choosing && returnFocus.current) {
      returnFocus.current = false;
      buyBar.current?.querySelector('button')?.focus();
    }
  }, [choosing]);

  // The chosen size, only while it can still be bought; if it cannot, it clears and nothing else is picked for the shopper.
  const chosen: ShopOption | null = options.find((option) => option.id === selectedId && canAdd(option)) ?? null;
  const lost = selectedId !== null && chosen === null;
  const onlyOne = onlyOneLikeThis(options);
  const baseBar = buyBarState(options, chosen);
  const bar = lost && baseBar.action === 'add' ? ({ label: chooseLabel(options), action: 'choose' } as const) : baseBar;

  function press() {
    if (bar.action === 'choose') {
      setChoosing(true);
      return;
    }
    if (bar.action !== 'add') return;
    const target = chosen ?? startingChoice(options);
    if (target) add(target);
  }

  return (
    <div className={styles.layout}>
      {gallery}
      <section className={styles.details} aria-label={`${product.name} details`}>
      <ProductSummary product={product} chosen={chosen} />
      {onlyOne && <p className={styles.onlyOne}>Only one like this</p>}
      {options.length > 0 ? (
        <>
          <dl className={styles.facts}>
            <div><dt>Finish</dt><dd>{FINISH_LABELS[product.finish]}</dd></div>
            {product.dimensions && (
              <div><dt>Dimensions</dt><dd>{product.dimensions}</dd></div>
            )}
            {chosen && <div><dt>Availability</dt><dd>In stock</dd></div>}
            {product.soldAsPair && <div><dt>Sold as</dt><dd>Pair</dd></div>}
          </dl>
          <VariantSelector options={options} selectedId={chosen?.id ?? null} onChange={setSelectedId} />
        </>
      ) : (
        <p className={styles.unavailable} role="status">
          No sizes are available right now.
        </p>
      )}
      <AskOnWhatsapp number={whatsappNumber} message={productQuestion(product.name, product.slug.toUpperCase())} />
      <StickyMobileCta ref={buyBar} price={priceForDisplay(options, chosen)} state={bar} onPress={press} />
      {choosing ? (
        <SizeSheet
          name={product.name}
          imageUrl={product.photo ? thumbSrc(product.photo) : ''}
          options={options}
          onChoose={(option) => {
            setSelectedId(option.id);
            add(option);
            returnFocus.current = true;
            setChoosing(false);
          }}
          onClose={() => {
            returnFocus.current = true;
            setChoosing(false);
          }}
        />
      ) : null}
      </section>
      <div className={styles.more}>
        <ProductDetails product={product} chosen={chosen} />
      </div>
    </div>
  );
}
