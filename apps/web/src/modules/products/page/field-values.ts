import type { ProductDetails } from '../../../server/admin/product-draft';
import type { FieldName } from '../saves/engine';

/**
 * A product's values as the saving engine holds them, one per field. Silver is one field: the silver
 * category when the price is worked out, else purity and finish.
 */
export function fieldValues(product: ProductDetails): Record<FieldName, unknown> {
  return {
    name: product.name,
    code: product.code,
    categoryId: product.categoryId,
    silver:
      product.method === 'calculator'
        ? { silverCategoryId: product.silverCategoryId }
        : { purity: product.purity, finish: product.finish },
    purityVerified: product.purityVerified,
    description: product.description,
    careInstructions: product.careInstructions,
    returnEligibility: product.returnEligibility,
    dimensions: product.dimensions,
    shippingWeightCentigrams: product.shippingWeightCentigrams,
    packageNote: product.packageNote,
    searchTitle: product.searchTitle,
    searchDescription: product.searchDescription,
    soldAsPair: product.soldAsPair,
    lowStockLimit: product.lowStockLimit,
    occasionIds: product.occasionIds,
    styleIds: product.styleIds,
    shownFields: product.shownFields,
  };
}
