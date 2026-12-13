'use client';

import { quickAdd, type ShopOption } from '@argiva/domain';
import { useEffect, useRef, useState } from 'react';
import styles from './quick-add.module.css';
import { SizeSheet } from './size-sheet';
import { useAddToBag } from './use-add-to-bag';

export interface QuickAddProduct {
  slug: string;
  name: string;
  /** The bag's small picture; empty when the product has none. */
  imageUrl: string;
  options: ShopOption[];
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
