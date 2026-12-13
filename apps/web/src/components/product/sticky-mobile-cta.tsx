import { type ShopPrice } from '@argiva/domain';
import { Button, Price } from '@argiva/ui';
import type { Ref } from 'react';
import styles from './sticky-mobile-cta.module.css';

interface StickyMobileCtaProps {
  price: ShopPrice | null;
  state: { label: string; action: 'add' | 'choose' | 'none' };
  onPress: () => void;
  /** The bar's group, so the page can return focus to its button after the size sheet closes. */
  ref?: Ref<HTMLDivElement>;
}

/** The buy bar: draws the price and one button. What the button does is decided by the domain rules, not here. */
export function StickyMobileCta({ price, state, onPress, ref }: StickyMobileCtaProps) {
  return (
    <div ref={ref} className={styles.purchase} role="group" aria-label="Purchase">
      {price !== null && (
        <p className={styles.price}>
          {price.from && <span className={styles.from}>From </span>}
          <Price paise={price.paise} />
        </p>
      )}
      <Button className={styles.button} disabled={state.action === 'none'} aria-haspopup={state.action === 'choose' ? 'dialog' : undefined} onClick={onPress}>
        {state.label}
      </Button>
    </div>
  );
}
