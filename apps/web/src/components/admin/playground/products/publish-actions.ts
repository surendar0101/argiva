/**
 * Practice publishing and unpublishing, by the real rules: only the Owner and Managers, what
 * publishing needs is `missingForPublishing`, and a draft or published product changes nowhere but
 * in practice (the shop reads none of these products).
 */
import { missingForPublishing } from '@argiva/domain';
import { priceMark } from '../../../../lib/price-mark';
import { notReadyMessage, PRICES_CHANGED, PUBLISH_CATEGORY_DEACTIVATED, PUBLISH_SILVER_DEACTIVATED } from '../../../../lib/refusal-messages';
import { change, findProduct, stop, touch } from './change';
import type { Outcome, PracticeProduct, PracticeProducts, TryAs } from './types';

export const pricesOf = (product: PracticeProduct): string =>
  priceMark([...product.sizes, ...product.pieces].map((item) => ({ ...item, priced: item.price !== null })));

/** Publishes, or with `publish: false` takes the product back to a draft. */
export function setPublished(
  state: PracticeProducts,
  tryAs: TryAs,
  { productId, publish, seenPrices }: { productId: string; publish: boolean; seenPrices?: string | undefined },
): Outcome {
  return change(state, tryAs, 'products.manage', (next) => {
    const product = findProduct(next, productId);
    if (product.state === 'archived') stop('archived');
    if ((product.state === 'published') === publish) stop('nothing_changed');
    if (publish) {
      // A deactivated category unpublishes nothing, but nothing new is published with one.
      if (!next.categories.find((one) => one.id === product.categoryId)?.active) {
        stop('invalid_category', PUBLISH_CATEGORY_DEACTIVATED);
      }
      if (product.silverCategoryId && !next.silver.find((one) => one.id === product.silverCategoryId)?.active) {
        stop('invalid_silver_category', PUBLISH_SILVER_DEACTIVATED);
      }
      const missing = missingForPublishing(product);
      if (missing.length) stop('not_ready', notReadyMessage(missing));
      // As the server: nothing goes live at a price the publisher never saw.
      if (seenPrices !== undefined && seenPrices !== pricesOf(product)) stop('stale', PRICES_CHANGED);
    }
    product.state = publish ? 'published' : 'draft';
    touch(product);
  });
}
