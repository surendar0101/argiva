/** Quick add's sizes and prices, read the same way by the server and by Practice. */
import type { QuickAddInput } from '../server/admin/quick-add';
import { MAX_SIZE_VALUES } from './pricing-limits';
import { parseSizes, quantitySchema, typedPriceSchema } from './product-schema';
import { refuse } from './refusal-messages';

export function readParts(input: QuickAddInput) {
  const { sizes, prices } = input;
  if (!Array.isArray(sizes) || !Array.isArray(prices) || prices.length > MAX_SIZE_VALUES) return refuse('invalid_sizes');
  if (sizes.some((size) => !size || typeof size !== 'object') || prices.some((price) => !price || typeof price !== 'object')) {
    return refuse('invalid_sizes');
  }
  const ticked = parseSizes(sizes);
  if (!ticked.ok) return ticked;
  const wanted = [];
  for (const [index, size] of ticked.sizes.entries()) {
    const quantity = quantitySchema.safeParse(sizes[index]!.quantity);
    if (!quantity.success) return refuse('invalid_quantity');
    wanted.push({ ...size, quantity: quantity.data });
  }
  const priced = [];
  for (const price of prices) {
    const typed = typedPriceSchema.safeParse(price.paise);
    if (!typed.success || typed.data === undefined) return refuse('invalid_price');
    const sizeValueId = typeof price.sizeValueId === 'string' ? price.sizeValueId.toLowerCase() : price.sizeValueId;
    if (!wanted.some((size) => size.sizeValueId === sizeValueId)) return refuse('invalid_sizes');
    priced.push({ sizeValueId, paise: typed.data });
  }
  if (new Set(priced.map((price) => price.sizeValueId)).size !== priced.length) return refuse('invalid_sizes');
  return { ok: true as const, sizes: wanted, prices: priced };
}
