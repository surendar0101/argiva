/**
 * Offers and charges of a practice product: the real price screen's parts (price-step.tsx) on
 * practice data. Everything is read and written on this device.
 */
import { can } from '@argiva/domain';
import type { PriceResult } from '@argiva/pricing';
import { useMemo } from 'react';
import { STATE_LABELS, STATE_TONES } from '../../../../lib/product-labels';
import { ProductLink } from '../../../../modules/products/nav';
import type { ProductView } from '../../../../server/admin/product-reads';
import styles from '../../admin.module.css';
import { PriceStep, targetsOf } from '../../products/price-step';
import { Gone } from './gone';
import type { PhotoUrls } from './photo-urls';
import { practiceDesk } from './practice-desk';
import { practiceCharges } from './practice-forms';
import type { PracticeHost } from './practice-host';
import { suggestPrice } from './price-actions';
import type { PracticeProducts, TryAs } from './types';
import { practiceChoices, practiceOffers, practiceRequests, practiceView } from './views';

function suggestionsFor(state: PracticeProducts, role: TryAs, product: ProductView): Record<string, PriceResult> {
  if (product.method !== 'calculator' || !can(role, 'products.price')) return {};
  const { sizes, pieces } = targetsOf(product);
  return Object.fromEntries(
    [...sizes, ...pieces]
      .filter((target) => target.open)
      .flatMap((target) => {
        const suggested = suggestPrice(state, role, { type: target.type, id: target.id });
        return suggested.ok ? [[target.id, suggested.result] as const] : [];
      }),
  );
}

export function PracticePrice({
  state,
  productId,
  host,
  urls,
}: {
  state: PracticeProducts;
  productId: string;
  host: PracticeHost;
  urls: PhotoUrls;
}) {
  const { userId, role, apply, read } = host;
  const actions = useMemo(() => {
    const options = { userId, role, apply, read, urls };
    const { savePrice, saveOffer } = practiceDesk(options);
    return { savePrice, saveOffer, ...practiceCharges(options) };
  }, [userId, role, apply, read, urls]);
  const product = practiceView(state, productId, urls);
  if (!product) return <Gone />;
  const choices = practiceChoices(state);
  const address = `/admin/products/${product.id}`;

  return (
    <>
      <p>
        <ProductLink href={address}>Back to the product</ProductLink>
      </p>
      <h2>{product.name}</h2>
      <ul className={styles.facts}>
        <li>{product.code}</li>
        <li data-tone={STATE_TONES[product.state]}>{STATE_LABELS[product.state]}</li>
      </ul>
      <PriceStep
        product={product}
        role={role}
        silver={choices.silver.find((one) => one.id === product.silverCategoryId)}
        suggestions={suggestionsFor(state, role, product)}
        stale={new Set(practiceRequests(state).filter((one) => one.stale).map((one) => one.id))}
        actions={actions}
        offers={practiceOffers(state, product.id)}
        sizesLink={<ProductLink href={`${address}#section-sizes`}>the product page</ProductLink>}
        decideLink={(label) => <ProductLink href="/admin/approvals">{label} in Approvals</ProductLink>}
        next={null}
      />
    </>
  );
}
