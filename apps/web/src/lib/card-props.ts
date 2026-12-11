import { quickAdd } from '@argiva/domain';
import type { CatalogProduct } from './catalog';
import type { ShopPhoto } from './shop-photos';

/** Two cards across on a phone, four on a wide screen. */
const CARD_SIZES = '(min-width: 60rem) 25vw, 50vw';

/** The smallest stored size at least 800 px wide (or the widest there is): sharp enough on a wide card, light to load. */
function hoverSrc(photo: ShopPhoto): string {
  const sizes = photo.srcSet.split(',').map((entry) => {
    const [src = '', width = ''] = entry.trim().split(/\s+/);
    return { src, width: Number.parseInt(width, 10) };
  });
  return (sizes.find((size) => size.width >= 800) ?? sizes[sizes.length - 1])?.src ?? photo.src;
}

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
    ...(product.price !== null && quickAdd(product.options).kind === 'none' ? { soldOut: true } : {}),
    ...(product.worn
      ? { hoverImage: { src: hoverSrc(product.worn), alt: product.worn.alt, width: product.worn.width, height: product.worn.height } }
      : {}),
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
