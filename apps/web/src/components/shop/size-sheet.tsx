'use client';

import { canAdd, chooseLabel, type ShopOption } from '@argiva/domain';
import { formatInr } from '@argiva/ui';
import { useEffect, useId, useRef } from 'react';
import styles from './size-sheet.module.css';

interface SizeSheetProps {
  name: string;
  imageUrl: string;
  options: readonly ShopOption[];
  onChoose: (option: ShopOption) => void;
  onClose: () => void;
}

/** A modal sheet to pick a size, rising from the bottom on a phone. Sold-out sizes stay in the list, disabled. */
export function SizeSheet({ name, imageUrl, options, onChoose, onClose }: SizeSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const prices = new Set(options.filter((option) => option.pricePaise !== null).map((option) => option.pricePaise));
  const pricesDiffer = prices.size > 1;
  const sharedPrice = prices.size === 1 ? [...prices][0] : null;

  return (
    // The click handler only serves pointer users on the backdrop; Escape and the close button serve keyboards.
    <dialog
      ref={dialogRef}
      className={styles.sheet}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.panel}>
        <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
          ×
        </button>
        <div className={styles.head}>
          {/* The bag's own small stored size; no image service is used. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {imageUrl ? <img className={styles.picture} src={imageUrl} alt="" width={92} height={92} /> : null}
          <div>
            <h2 id={titleId} className={styles.name}>
              {name}
            </h2>
            {sharedPrice !== null && sharedPrice !== undefined ? <p className={styles.price}>{formatInr(sharedPrice)}</p> : null}
          </div>
        </div>
        <p className={styles.question}>{chooseLabel(options)}</p>
        <ul className={styles.sizes}>
          {options.map((option) => {
            const unavailable = !canAdd(option);
            return (
              <li key={option.id}>
                <button type="button" className={styles.size} disabled={unavailable} onClick={() => onChoose(option)}>
                  <span>{option.label}</span>
                  {unavailable ? (
                    <span className={styles.note}>{option.maxQuantity === 0 ? 'Sold out' : 'Price unavailable'}</span>
                  ) : pricesDiffer ? (
                    <span className={styles.note}>{formatInr(option.pricePaise as number)}</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
