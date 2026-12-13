import { canAdd, generateCompositionLabel } from '@argiva/domain';
import type { Metadata } from 'next';
import type { CatalogProduct, ProductDetail } from './catalog';
import { formatRupees } from './rupees';
import { photoAlt } from './shop-photos';

export const SITE_NAME = 'ARGIVA Silvers';
export const TAGLINE = 'Modern Silver. Timeless Stories.';
/** The picture a shared link shows when the page has none of its own. */
const SHARE_IMAGE = { url: '/images/shop/share.jpg', width: 1200, height: 630, alt: SITE_NAME };

export interface BreadcrumbItem {
  name: string;
  path: string;
}

function productPath(slug: string): string {
  return `/products/${encodeURIComponent(slug)}`;
}

function absoluteUrl(path: string, baseUrl: string): string {
  return new URL(path, baseUrl).toString();
}

function formatPaise(paise: number): string {
  const amount = Math.abs(paise);
  const sign = paise < 0 ? '-' : '';
  return `${sign}${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, '0')}`;
}

/**
 * Settings every page starts from. They name no address: a page that did not name its own would
 * otherwise tell search engines it is the home page.
 */
export function buildSiteMetadata(baseUrl: string, isProduction: boolean): Metadata {
  return {
    // Relative addresses, preview pictures included, are made absolute against this.
    metadataBase: new URL(baseUrl),
    title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
    description: TAGLINE,
    openGraph: { type: 'website', siteName: SITE_NAME, title: SITE_NAME, description: TAGLINE, images: [SHARE_IMAGE] },
    robots: { index: isProduction, follow: isProduction },
  };
}

interface PageMetadata {
  /** Left out on the home page, which keeps the site's own name. */
  title?: string;
  description: string;
  /** The page's own address, without filters. */
  path: string;
  image?: { url: string; width: number; height: number; alt: string };
}

/** One page's own title, words, address and preview. A page's `openGraph` replaces the site's whole, so it is all here. */
export function buildPageMetadata({ title, description, path, image = SHARE_IMAGE }: PageMetadata): Metadata {
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    openGraph: { type: 'website', siteName: SITE_NAME, title: title ?? SITE_NAME, description, url: path, images: [image] },
  };
}

/** A shared link on the live site never shows a sample picture: the first real one, else the shop's own. A piece with no real photo is kept out of search there. */
export function buildProductMetadata(product: ProductDetail, isProduction: boolean): Metadata {
  const words = product.metaDescription?.trim() || product.description;
  const { price } = product;
  const photo = product.photos.find((one) => !(isProduction && one.sample));
  const holdsSample = isProduction && !photo;

  return {
    ...buildPageMetadata({
      title: product.searchTitle?.trim() || product.name,
      description: price ? `${price.from ? 'From ' : ''}${formatRupees(price.paise)}. ${words}` : words,
      path: productPath(product.slug),
      ...(photo ? { image: { url: photo.src, width: photo.width, height: photo.height, alt: photo.alt } } : {}),
    }),
    twitter: { card: 'summary_large_image' },
    ...(holdsSample ? { robots: { index: false, follow: false } } : {}),
  };
}

export function buildProductJsonLd(product: ProductDetail, baseUrl: string, isProduction: boolean): Record<string, unknown> {
  const url = absoluteUrl(productPath(product.slug), baseUrl);
  const priced = product.options.filter((option) => option.pricePaise !== null);
  const offers = priced.map((option) => ({
    '@type': 'Offer',
    url,
    priceCurrency: 'INR',
    price: formatPaise(option.pricePaise!),
    availability: canAdd(option) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    itemCondition: 'https://schema.org/NewCondition',
  }));
  const prices = priced.map((option) => option.pricePaise!);
  const offer =
    offers.length === 0
      ? null
      : offers.length === 1
        ? offers[0]!
        : {
            '@type': 'AggregateOffer',
            priceCurrency: 'INR',
            lowPrice: formatPaise(Math.min(...prices)),
            highPrice: formatPaise(Math.max(...prices)),
            offerCount: offers.length,
            offers,
          };

  // A sample picture is not of the piece: the live site gives search engines none. Elsewhere samples are allowed.
  const shown = product.photos.filter((photo) => !(isProduction && photo.sample));
  const images = shown.map((photo, index) => ({
    '@type': 'ImageObject',
    url: absoluteUrl(photo.src, baseUrl),
    caption: photoAlt(product.name, photo, index, shown.length),
  }));

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description,
    url,
    sku: product.slug.toUpperCase(),
    material: generateCompositionLabel({ purity: product.purity, purityVerified: product.purityVerified, finish: product.finish }),
    brand: { '@type': 'Brand', name: SITE_NAME },
    ...(images.length > 0 ? { image: images } : {}),
    ...(offer ? { offers: offer } : {}),
  };
}

export function buildOrganizationJsonLd(baseUrl: string, instagramUrl?: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url: absoluteUrl('/', baseUrl),
    ...(instagramUrl ? { sameAs: [instagramUrl] } : {}),
  };
}

export function buildBreadcrumbJsonLd(items: BreadcrumbItem[], baseUrl: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path, baseUrl),
    })),
  };
}

/** The pieces a list page shows, in the order shown; the live site leaves out sample pieces. Null when none are left. */
export function buildItemListJsonLd(
  items: Pick<CatalogProduct, 'name' | 'slug' | 'sample'>[],
  baseUrl: string,
  isProduction: boolean,
): Record<string, unknown> | null {
  const listed = items.filter((item) => !(isProduction && item.sample));
  if (listed.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: listed.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      url: absoluteUrl(productPath(item.slug), baseUrl),
    })),
  };
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/[<>&]/g, (character) => {
    switch (character) {
      case '<':
        return '\\u003c';
      case '>':
        return '\\u003e';
      case '&':
        return '\\u0026';
      default:
        return character;
    }
  });
}
