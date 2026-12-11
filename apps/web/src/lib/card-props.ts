import type { CatalogProduct } from './catalog';

/** Two cards across on a phone, four on a wide screen. */
const CARD_SIZES = '(min-width: 60rem) 25vw, 50vw';

/**
 * What a product card shows besides the name, finish and silver label: the price (with the normal
 * one while an offer runs, and "From" when sizes differ), the weight when the product shows it, and
 * its first photo.
 */
export function cardProps(product: CatalogProduct) {
  return {
    pricePaise: product.price?.paise ?? null,
    wasPaise: product.price?.wasPaise ?? null,
    from: product.price?.from ?? false,
    ...(product.weightCentigrams === null ? {} : { weightGrams: product.weightCentigrams / 100 }),
    ...(product.photo?.sample ? { sample: true } : {}),
    ...(product.photo
      ? {
          image: {
            src: product.photo.src,
            srcSet: product.photo.srcSet,
            sizes: CARD_SIZES,
            alt: product.photo.alt,
            width: product.photo.width,
            height: product.photo.height,
          },
        }
      : {}),
  };
}
