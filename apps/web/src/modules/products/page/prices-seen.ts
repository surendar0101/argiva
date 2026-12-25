/**
 * Which prices the person publishing knows: those on their screen when they decided, and those they
 * saved themselves since. Any other must not go live by their tap.
 */
import type { PageProduct } from './page-product';

/**
 * A price this person saved: its amount as typed, and the `priceVersion` that save gave it. Both must
 * match: the same amount saved again with other GST has another final price, and another version.
 */
export interface OwnPrice {
  paise: number;
  version: number;
}

/** The version a price save gives: one up, and one more where a new weight clears the old price first. */
export const savedVersion = (was: { priceVersion: number; priced: boolean } | null, reweighed = false) =>
  (was?.priceVersion ?? 1) + (reweighed && was?.priced ? 2 : 1);

type Prices = Pick<PageProduct, 'sizes' | 'pieces' | 'priceMark'>;

/** A size is known by its value, as one just ticked has no id on the page yet. */
export const sizeKey = (sizeValueId: string | null) => `size:${sizeValueId ?? 'one'}`;
export const pieceKey = (id: string) => `piece:${id}`;

const byKey = ({ sizes, pieces }: Prices) =>
  new Map<string, PageProduct['sizes'][number] | PageProduct['pieces'][number]>([
    ...sizes.map((size) => [sizeKey(size.sizeValueId), size] as const),
    ...pieces.map((piece) => [pieceKey(piece.id), piece] as const),
  ]);

/** This person's own saves that the page does not show yet. */
export function notShown(shown: Prices, own: ReadonlyMap<string, OwnPrice>): string[] {
  const items = byKey(shown);
  return [...own].filter(([key, { version }]) => (items.get(key)?.priceVersion ?? 0) < version).map(([key]) => key);
}

/** The `priceMark` to publish with: of the prices as they are now if all are known, else of those seen. */
export function markToSend(seen: Prices, now: Prices, own: ReadonlyMap<string, OwnPrice>): string {
  const before = byKey(seen);
  const known = (key: string, item: PageProduct['sizes'][number] | PageProduct['pieces'][number]) => {
    const was = before.get(key);
    if (was?.priced && was.id === item.id && was.priceVersion === item.priceVersion) return true;
    const saved = own.get(key);
    return saved !== undefined && item.priceVersion === saved.version && item.price?.beforeGstPaise === saved.paise;
  };
  const sizes = new Map(now.sizes.map((size) => [size.id, size]));
  const all =
    now.sizes.every((size) => !size.priced || known(sizeKey(size.sizeValueId), size)) &&
    now.pieces.every((piece) => {
      if (!piece.priced || known(pieceKey(piece.id), piece)) return true;
      // One without a price takes its size's, which is known by now.
      const size = sizes.get(piece.sizeId);
      return !before.get(pieceKey(piece.id))?.priced && Boolean(size?.price) && piece.price?.finalPaise === size?.price?.finalPaise;
    });
  return all ? now.priceMark : seen.priceMark;
}
