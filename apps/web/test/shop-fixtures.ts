// Products as the shop's screens receive them, for tests that do not need a database.
import type { CatalogProduct, ProductDetail } from '../src/lib/catalog';

export const option = (over: Partial<CatalogProduct['options'][number]> = {}): CatalogProduct['options'][number] => ({
  id: 'size:one',
  label: 'One size',
  pricePaise: 250000,
  wasPaise: null,
  weightCentigrams: null,
  maxQuantity: 5,
  ...over,
});

/** Priced at Rs 2,500, in stock, no photos. */
export function catalogProduct(over: Partial<CatalogProduct> = {}): CatalogProduct {
  const options = over.options ?? [option()];
  return {
    id: 'product-1',
    name: 'Plain Chain',
    slug: 'plain-chain',
    price: { paise: 250000, wasPaise: null, from: false },
    options,
    purity: '92.5',
    purityVerified: true,
    finish: 'plain',
    weightCentigrams: null,
    soldAsPair: false,
    photo: null,
    worn: null,
    categorySlug: 'chains-and-pendants',
    sample: false,
    categoryName: 'Chains & Pendants',
    publishedAt: null,
    occasions: [],
    ...over,
  };
}

export const photo = (over: Partial<NonNullable<CatalogProduct['photo']>> = {}): NonNullable<CatalogProduct['photo']> => ({
  src: '/photos/p/a/1200.webp',
  srcSet: '/photos/p/a/400.webp 400w, /photos/p/a/1200.webp 1200w',
  width: 1200,
  height: 1500,
  alt: 'A plain chain on a dark cloth',
  sample: false,
  ...over,
});

export function productDetail(over: Partial<ProductDetail> = {}): ProductDetail {
  return {
    ...catalogProduct(),
    description: 'A silver chain for everyday wear.',
    careInstructions: null,
    returnEligibility: null,
    dimensions: null,
    searchTitle: null,
    metaDescription: null,
    category: { name: 'Chains & Pendants', slug: 'chains-and-pendants' },
    photos: [],
    ...over,
  };
}
