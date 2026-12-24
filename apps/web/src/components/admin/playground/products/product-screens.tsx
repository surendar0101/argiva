'use client';

/** A practice product's steps, built from the real screens' own parts. */
import { can, mayEditDetails } from '@argiva/domain';
import type { PriceResult } from '@argiva/pricing';
import { Button } from '@argiva/ui';
import styles from '../../admin.module.css';
import { CheckSummary } from '../../products/check-summary';
import { DetailsForm } from '../../products/details-form';
import { DetailsSummary } from '../../products/details-summary';
import { PhotosStep } from '../../products/photos-step';
import { PriceStep, targetsOf } from '../../products/price-step';
import { ProductActionButtons } from '../../products/product-action-buttons';
import { PublishButtons } from '../../products/publish-buttons';
import productStyles from '../../products/products.module.css';
import { SizesStep } from '../../products/sizes-step';
import { STATE_LABELS, STATE_TONES } from '../../../../lib/product-labels';
import { PRODUCT_STEPS, type ProductStep } from '../../../../lib/product-steps';
import type { ProductView } from '../../../../server/admin/product-reads';
import type { PracticeAnswers } from './practice-answers';
import { suggestPrice } from './price-actions';
import type { PracticeProducts, TryAs } from './types';
import { practiceChoices, practiceOffers, practiceRequests } from './views';

export function NewProduct({ state, answers }: { state: PracticeProducts; answers: PracticeAnswers }) {
  return <DetailsForm action={answers.saveDetails} suggest={answers.suggestCode(state)} choices={practiceChoices(state)} />;
}

function suggestionsFor(state: PracticeProducts, tryAs: TryAs, product: ProductView): Record<string, PriceResult> {
  if (product.method !== 'calculator' || !can(tryAs, 'products.price')) return {};
  const { sizes, pieces } = targetsOf(product);
  return Object.fromEntries(
    [...sizes, ...pieces]
      .filter((target) => target.open)
      .flatMap((target) => {
        const suggested = suggestPrice(state, tryAs, { type: target.type, id: target.id });
        return suggested.ok ? [[target.id, suggested.result] as const] : [];
      }),
  );
}

export function ProductScreen({
  state,
  tryAs,
  product,
  step,
  answers,
  onStep,
  onBack,
  onApprovals,
}: {
  state: PracticeProducts;
  tryAs: TryAs;
  product: ProductView;
  step: ProductStep;
  answers: PracticeAnswers;
  onStep: (step: ProductStep) => void;
  onBack: () => void;
  onApprovals: () => void;
}) {
  const choices = practiceChoices(state);
  const link = (label: string, onClick: () => void) => (
    <Button variant="outline" onClick={onClick}>
      {label}
    </Button>
  );
  const actions = (
    <ProductActionButtons
      product={product}
      role={tryAs}
      copy={answers.copyProduct}
      archive={answers.archiveProduct}
      restore={answers.restoreProduct}
    />
  );
  const chargesFixed =
    !can(tryAs, 'products.price') &&
    (product.lineOverrides.length > 0 || product.pieces.some((piece) => piece.lineOverrides.length > 0));

  return (
    <>
      <div className={styles.actions}>{link('Back to practice products', onBack)}</div>
      <ul className={styles.facts}>
        <li>{product.code}</li>
        <li data-tone={STATE_TONES[product.state]}>{STATE_LABELS[product.state]}</li>
      </ul>
      <nav aria-label="Product steps">
        <ol className={productStyles.steps}>
          {PRODUCT_STEPS.map(([id, label]) => (
            <li key={id}>
              <Button variant={id === step ? 'primary' : 'outline'} aria-current={id === step ? 'step' : undefined} onClick={() => onStep(id)}>
                {label}
              </Button>
            </li>
          ))}
        </ol>
      </nav>
      {product.state === 'archived' ? (
        <div className={styles.notice}>
          <p>This product is archived, so nothing on it can be changed. Restore it first, or copy it.</p>
          {step === 'check' ? null : actions}
        </div>
      ) : null}
      {step === 'details' ? (
        mayEditDetails(tryAs, product.state) ? (
          <DetailsForm
            action={answers.saveDetails}
            suggest={answers.suggestCode(state)}
            choices={choices}
            initial={product}
            chargesFixed={chargesFixed}
          />
        ) : (
          <>
            {product.state === 'published' ? (
              <p>This product is published. Only the Owner and Managers can change its details.</p>
            ) : null}
            <DetailsSummary product={product} choices={choices} />
          </>
        )
      ) : null}
      {step === 'photos' ? (
        <>
          <PhotosStep
            practice
            product={product}
            editable={can(tryAs, 'products.edit') && mayEditDetails(tryAs, product.state)}
            uploadsOn
            actions={answers.photos}
            next={<div className={styles.actions}>{link('Next: sizes and pieces', () => onStep('sizes'))}</div>}
          />
        </>
      ) : null}
      {step === 'sizes' ? (
        <SizesStep
          product={product}
          role={tryAs}
          lists={{ ok: true, sizeLists: choices.sizeLists }}
          actions={answers}
          next={<div className={styles.actions}>{link('Next: price', () => onStep('price'))}</div>}
        />
      ) : null}
      {step === 'price' ? (
        <PriceStep
          product={product}
          role={tryAs}
          silver={choices.silver.find((one) => one.id === product.silverCategoryId)}
          suggestions={suggestionsFor(state, tryAs, product)}
          stale={new Set(practiceRequests(state).filter((one) => one.stale).map((one) => one.id))}
          actions={answers}
          offers={practiceOffers(state, product.id)}
          sizesLink={link('step 3', () => onStep('sizes'))}
          decideLink={(label) => link(`${label} in Approvals`, onApprovals)}
          next={<div className={styles.actions}>{link('Next: check', () => onStep('check'))}</div>}
        />
      ) : null}
      {step === 'check' ? (
        <>
          <CheckSummary product={product} />
          {product.state === 'archived' ? null : (
            <PublishButtons
              product={product}
              role={tryAs}
              publish={answers.publishProduct}
              unpublish={answers.unpublishProduct}
            />
          )}
          <h2>Copy or archive</h2>
          {actions}
        </>
      ) : null}
    </>
  );
}
