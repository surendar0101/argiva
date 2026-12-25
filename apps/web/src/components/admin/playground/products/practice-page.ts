/**
 * What the product page is drawn from, in practice: the same shapes the real page's server makes, by
 * the same functions (`toPageProduct`, `fieldValues`, the calculator).
 */
import { can } from '@argiva/domain';
import { fieldValues } from '../../../../lib/product-field-values';
import { toPageProduct } from '../../../../modules/products/page/page-product';
import type { GoLiveBlocker } from '../../../../server/admin/publishing';
import type { PhotoUrls } from './photo-urls';
import { suggestPrice } from './price-actions';
import type { PracticeProducts, TryAs } from './types';
import { practiceView } from './views';

/** Why publishing would refuse it besides what is missing. Practice has no sample photos. */
function blockersOf(state: PracticeProducts, productId: string): GoLiveBlocker[] {
  const product = state.products.find((one) => one.id === productId)!;
  if (product.state !== 'draft') return [];
  const silver = state.silver.find((one) => one.id === product.silverCategoryId);
  return [
    ...(state.categories.find((one) => one.id === product.categoryId)?.active ? [] : ['category_off' as const]),
    ...(silver && !silver.active ? ['silver_retired' as const] : []),
  ];
}

export function practicePage(state: PracticeProducts, productId: string, role: TryAs, urls: PhotoUrls) {
  // A photo this page does not hold has no address: the screen says it was not kept.
  const view = practiceView(state, productId, urls);
  if (!view) return null;
  const suggested: Record<string, number> = {};
  if (view.method === 'calculator' && can(role, 'products.price')) {
    const targets = [
      ...view.sizes.map((size) => ({ type: 'size' as const, id: size.id })),
      ...view.pieces.map((piece) => ({ type: 'piece' as const, id: piece.id })),
    ];
    for (const target of targets) {
      const answer = suggestPrice(state, role, target);
      if (answer.ok && answer.result.ok) suggested[target.id] = answer.result.suggestedPaise!;
    }
  }
  return { product: toPageProduct(view, role, blockersOf(state, productId)), values: fieldValues(view), suggested };
}
