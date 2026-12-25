/**
 * Stands for the saved prices of a product as someone saw them: each priced size and piece with its
 * `priceVersion`, which goes up whenever its saved price changes. Publishing compares it with the
 * prices there are, so that no price goes live that the publisher never saw. It holds no amount.
 */
export const priceMark = (items: readonly { id: string; priceVersion: number; priced: boolean }[]): string =>
  items
    .filter((item) => item.priced)
    .map((item) => `${item.id}:${item.priceVersion}`)
    .sort()
    .join(',');
