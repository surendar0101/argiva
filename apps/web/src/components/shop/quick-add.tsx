'use client';

import { canAdd, quickAdd, type ShopOption } from '@argiva/domain';
import { useEffect, useRef, useState } from 'react';
import { useCart } from '../cart/cart-context';
import styles from './quick-add.module.css';
import { SizeSheet } from './size-sheet';
import { useToast } from './toast';

export interface QuickAddProduct {
  slug: string;
  name: string;
  /** The bag's small picture; empty when the product has none. */
  imageUrl: string;
  options: ShopOption[];
}

/** What a shopper is told after tapping +, and whether the bag changed. */
function useAddToBag(product: QuickAddProduct) {
  const { items, addItem } = useCart();
  const { say } = useToast();
  return (option: ShopOption) => {
    if (!canAdd(option)) return;
    const inBag = items.find((item) => item.variantId === option.id)?.quantity ?? 0;
    if (inBag >= option.maxQuantity) {
      say(
        option.maxQuantity === 1
          ? `${product.name} is already in your bag`
          : `All ${option.maxQuantity} of ${product.name} are already in your bag`,
      );
      return;
    }
    addItem({
      variantId: option.id,
      productName: product.name,
      variantName: option.label,
      pricePaise: option.pricePaise as number,
      quantity: 1,
      imageUrl: product.imageUrl,
      maxQuantity: option.maxQuantity,
    });
    say(`${product.name} added to your bag`);
  };
}

/**
 * The + on a product card. One choice goes straight into the bag; several open a sheet to pick a
 * size. The bag drawer stays shut: the message and the bell are the answer.
 */
export function QuickAdd({ product }: { product: QuickAddProduct }) {
  const add = useAddToBag(product);
  const [choosing, setChoosing] = useState(false);
  const plus = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  // The sheet closes in its own cleanup, which runs before this effect: only then can focus go back.
  useEffect(() => {
    if (!choosing && returnFocus.current) {
      returnFocus.current = false;
      plus.current?.focus();
    }
  }, [choosing]);
  const what = quickAdd(product.options);
  if (what.kind === 'none') return null;

  return (
    <>
      <button
        ref={plus}
        type="button"
        className={styles.plus}
        aria-label={`Add ${product.name} to your bag`}
        aria-haspopup={what.kind === 'choose' ? 'dialog' : undefined}
        onClick={() => (what.kind === 'one' ? add(what.option) : setChoosing(true))}
      >
        <svg viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M10 4v12M4 10h12" />
        </svg>
      </button>
      {what.kind === 'choose' && choosing ? (
        <SizeSheet
          name={product.name}
          imageUrl={product.imageUrl}
          options={what.options}
          onChoose={(option) => {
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
    </>
  );
}
