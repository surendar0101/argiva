import { generateCompositionLabel } from '@argiva/domain';
import { FINISH_LABELS, PURITY_LABELS } from '../../../lib/pricing-labels';
import { METHOD_LABELS, TRACKING_LABELS } from '../../../lib/product-labels';
import type { ProductView } from '../../../server/admin/product-reads';
import styles from '../admin.module.css';
import type { ProductChoices } from './choices';

/** A product's details for someone who may look but not change. */
export function DetailsSummary({ product, choices }: { product: ProductView; choices: ProductChoices }) {
  const named = (list: { id: string; name: string }[], ids: (string | null)[]) =>
    list
      .filter((item) => ids.includes(item.id))
      .map((item) => item.name)
      .join(', ');
  const facts: [string, string | null][] = [
    ['Shop category', named(choices.categories, [product.categoryId])],
    ['Label customers will see', generateCompositionLabel(product.composition)],
    ['Purity', PURITY_LABELS[product.composition.purity]],
    ['Finish', FINISH_LABELS[product.composition.finish]],
    ['Silver category', named(choices.silver, [product.silverCategoryId])],
    ['How you keep count', TRACKING_LABELS[product.tracking]],
    ['How the price is set', METHOD_LABELS[product.method]],
    ['Size list', named(choices.sizeLists, [product.sizeListId]) || 'One size'],
    ['Sold as a pair', product.soldAsPair ? 'Yes' : 'No'],
    ['Occasions', named(choices.occasions, product.occasionIds)],
    ['Styles', named(choices.styles, product.styleIds)],
    ['Description', product.description],
    ['Care instructions', product.careInstructions],
    ['Return eligibility', product.returnEligibility],
    ['Dimensions', product.dimensions],
  ];
  return (
    <dl className={styles.details}>
      {facts.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value || 'Not entered'}</dd>
        </div>
      ))}
    </dl>
  );
}
