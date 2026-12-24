'use client';

/**
 * The Prices screens in practice: the real review and change-many tables, given practice rows and a
 * practice action. Nothing is sent anywhere; what is published here changes practice products only.
 */
import { can, changeMode } from '@argiva/domain';
import { Button } from '@argiva/ui';
import { useState } from 'react';
import styles from '../../admin.module.css';
import { BulkTable } from '../../prices/bulk-table';
import { ReviewTable } from '../../prices/review-table';
import type { PracticeAnswers } from './practice-answers';
import { pieceRateRows, reviewRows } from './review';
import type { PracticeProducts, TryAs } from './types';

type Screen = 'review' | 'many';

/** Only the categories some row uses, so no choice leads to an empty list. */
const used = <T extends { id: string }>(all: T[], ids: (string | null)[]) => all.filter((item) => ids.includes(item.id));

export function PricesPractice({
  state,
  tryAs,
  answers,
  onSilver,
}: {
  state: PracticeProducts;
  tryAs: TryAs;
  answers: PracticeAnswers;
  /** Goes to the practice silver rate and settings. */
  onSilver: () => void;
}) {
  const [screen, setScreen] = useState<Screen>('review');
  if (!can(tryAs, 'products.price') || changeMode(tryAs) === 'none') {
    return <p>Only the Owner and Managers publish prices. A Catalog Editor does not see this screen.</p>;
  }
  const mode = changeMode(tryAs) === 'apply' ? 'apply' : 'request';
  const review = reviewRows(state);
  const many = pieceRateRows(state);
  const shopCategories = (rows: { shopCategoryId: string | null }[]) =>
    used(state.categories, rows.map((row) => row.shopCategoryId)).map(({ id, name }) => ({ id, name }));

  return (
    <>
      <p>
        {mode === 'apply'
          ? 'Prices you publish here apply at once.'
          : 'Prices you publish here are sent to the Owner for approval. Nothing changes until the Owner approves them.'}
      </p>
      <p>
        Practice prices follow the practice silver rate, charges, rounding and GST. To change the practice silver rate, choose Silver and
        settings, open “{state.silver[0]?.name ?? 'a silver category'}” and save a new rate. That has to be done as the Owner in practice. Saving a rate
        changes no price by itself: come back here and the prices that no longer match are listed.
      </p>
      <div className={styles.actions}>
        <Button variant="outline" onClick={onSilver}>
          Open Silver and settings
        </Button>
      </div>
      <nav aria-label="Price screens" className={styles.actions}>
        {(
          [
            ['review', 'Review'],
            ['many', 'Change many'],
          ] as const
        ).map(([id, label]) => (
          <Button key={id} variant={screen === id ? 'primary' : 'outline'} aria-current={screen === id ? 'true' : undefined} onClick={() => setScreen(id)}>
            {label}
          </Button>
        ))}
      </nav>
      {screen === 'many' ? (
        <>
          <p>Raise or lower many piece-rate prices together, or type a new price into a row.</p>
          <BulkTable
            rows={many}
            action={answers.publishPrices}
            shopCategories={shopCategories(many)}
            rounding={state.rounding}
            gst={state.gst}
            mode={mode}
          />
        </>
      ) : (
        <>
          <p>
            Saving a rate, charge, rounding or GST does not change any price. The prices that no longer match are listed here. Tick the ones
            to publish.
          </p>
          <ReviewTable
            rows={review}
            action={answers.publishPrices}
            shopCategories={shopCategories(review)}
            silverCategories={used(state.silver, review.map((row) => row.silverCategoryId)).map(({ id, name }) => ({ id, name }))}
            gstOn={state.gst.enabled}
            mode={mode}
          />
        </>
      )}
      <p className={styles.hint}>
        Offers are tried on a practice product: choose Products, open one, then More details, then Offers and charges.
      </p>
    </>
  );
}
