/** The steps of a product, for the real screens and practice. `path` follows the product's address. */
export const PRODUCT_STEPS = [
  ['details', '1 Details', ''],
  ['photos', '2 Photos', '/photos'],
  ['sizes', '3 Sizes and pieces', '/sizes'],
  ['price', '4 Price', '/price'],
  ['check', '5 Check and publish', '/check'],
] as const;

export type ProductStep = (typeof PRODUCT_STEPS)[number][0];
