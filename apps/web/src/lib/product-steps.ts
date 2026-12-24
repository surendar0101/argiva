/** The steps of a product, for the real screens and practice. `path` follows the product's address. */
export const PRODUCT_STEPS = [
  ['details', '1 Details', ''],
  ['photos', '2 Photos', '#section-photos'],
  ['sizes', '3 Sizes and pieces', '#section-sizes'],
  ['price', '4 Price', '/price'],
  ['check', '5 Check and publish', '#section-publish'],
] as const;

export type ProductStep = (typeof PRODUCT_STEPS)[number][0];
