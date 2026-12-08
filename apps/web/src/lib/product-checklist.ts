/** What a product still needs before it could be published. Publishing itself arrives with photos. */
export function missingForPublish(product: {
  tracking: 'piece' | 'count';
  description: string | null;
  careInstructions: string | null;
  sizes: readonly { price: unknown }[];
  pieces: readonly { state: string }[];
}): string[] {
  const missing: string[] = [];
  if (!product.description) missing.push('Add a description (step 1).');
  if (!product.careInstructions) missing.push('Add care instructions (step 1).');
  if (!product.sizes.length) missing.push('Choose at least one size (step 2).');
  if (product.tracking === 'count') {
    if (!product.sizes.some((size) => size.price)) missing.push('Give at least one size an approved price (step 3).');
  } else if (!product.pieces.some((piece) => piece.state === 'available')) {
    missing.push('Have at least one available piece: add pieces (step 2) and give them an approved price (step 3).');
  }
  missing.push('Add at least one photo. Photos arrive in a coming update.');
  return missing;
}
