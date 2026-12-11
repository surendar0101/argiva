import { beforeEach, describe, expect, test, vi } from 'vitest';
import sitemap from '../app/sitemap';
import robots, { dynamic as robotsDynamic } from '../app/robots';
import { option, photo, productDetail } from '../../test/shop-fixtures';
import type { ProductDetail } from './catalog';
import {
  buildBreadcrumbJsonLd,
  buildItemListJsonLd,
  buildPageMetadata,
  buildOrganizationJsonLd,
  buildProductJsonLd,
  buildProductMetadata,
  buildSiteMetadata,
  serializeJsonLd,
} from './seo';

const mockState = vi.hoisted(() => ({
  appEnv: 'local',
  baseUrl: 'https://argiva.test',
  categories: [] as Array<{ slug: string }>,
  products: [] as Array<{ slug: string; updatedAt: Date; sample: boolean }>,
  policySlugs: [] as string[],
}));

vi.mock('@argiva/config', () => ({
  getConfig: () => ({ appEnv: mockState.appEnv, baseUrl: mockState.baseUrl }),
}));

vi.mock('./catalog', () => ({
  getCategories: vi.fn(() => Promise.resolve(mockState.categories)),
  getSitemapProducts: vi.fn(() => Promise.resolve(mockState.products)),
}));

vi.mock('./policies', () => ({
  getPolicySlugs: vi.fn(() => Promise.resolve(mockState.policySlugs)),
}));

const product: ProductDetail = productDetail({
  id: 'product-chain',
  name: 'Classic Curb Silver Chain',
  slug: 'classic-curb-silver-chain',
  description: 'A silver chain for everyday wear.',
  searchTitle: 'Classic Curb Chain | ARGIVA Silvers',
  metaDescription: 'A precision-crafted silver curb chain.',
  options: [
    option({ id: 'size:20', label: '20 inch', pricePaise: 12345, maxQuantity: 2 }),
    option({ id: 'size:24', label: '24 inch', pricePaise: null, maxQuantity: 0 }),
    option({ id: 'size:28', label: '28 inch', pricePaise: 15000, maxQuantity: 0 }),
  ],
});

beforeEach(() => {
  mockState.appEnv = 'local';
  mockState.baseUrl = 'https://argiva.test';
  mockState.categories = [];
  mockState.products = [];
  mockState.policySlugs = [];
});

describe('SEO helpers', () => {
  test('sets the site metadata base, title template, Open Graph defaults, and environment robots policy', () => {
    expect(buildSiteMetadata(mockState.baseUrl, false)).toMatchObject({
      metadataBase: new URL('https://argiva.test'),
      title: { default: 'ARGIVA Silvers', template: '%s | ARGIVA Silvers' },
      description: 'Modern Silver. Timeless Stories.',
      openGraph: {
        type: 'website',
        siteName: 'ARGIVA Silvers',
        images: [{ url: '/images/shop/share.jpg', width: 1200, height: 630 }],
      },
      robots: { index: false, follow: false },
    });
  });

  test('gives the site-wide settings no address of their own, so no page inherits the home address', () => {
    const site = buildSiteMetadata(mockState.baseUrl, true);
    expect(site.alternates).toBeUndefined();
    expect(site.openGraph).not.toHaveProperty('url');
  });

  test('a page names its own address and carries the share picture', () => {
    expect(buildPageMetadata({ title: 'Our story', description: 'Words.', path: '/our-story' })).toMatchObject({
      title: 'Our story',
      description: 'Words.',
      alternates: { canonical: '/our-story' },
      openGraph: { siteName: 'ARGIVA Silvers', title: 'Our story', url: '/our-story', images: [{ url: '/images/shop/share.jpg', width: 1200, height: 630 }] },
    });
  });

  test("a product's preview carries its first photo with size and alt, and its price in the description", () => {
    const shown = { ...product, price: { paise: 210000, wasPaise: null, from: true }, photos: [photo(), photo({ src: '/photos/p/b/1200.webp' })] };
    expect(buildProductMetadata(shown, false)).toMatchObject({
      description: 'From ₹2,100. A precision-crafted silver curb chain.',
      openGraph: { images: [{ url: '/photos/p/a/1200.webp', width: 1200, height: 1500, alt: 'A plain chain on a dark cloth' }] },
    });
  });

  test('a product with no price or photo keeps its words and the share picture', () => {
    const bare = { ...product, price: null, photos: [] };
    expect(buildProductMetadata(bare, false)).toMatchObject({
      description: 'A precision-crafted silver curb chain.',
      openGraph: { images: [{ url: '/images/shop/share.jpg' }] },
    });
  });

  test("on the live site a product's preview uses the first real photo, never a sample", () => {
    const photos = [photo({ sample: true }), photo({ src: '/photos/p/real/1200.webp' })];
    expect(buildProductMetadata({ ...product, photos }, true)).toMatchObject({ openGraph: { images: [{ url: '/photos/p/real/1200.webp' }] } });
    expect(buildProductMetadata({ ...product, photos: [photos[0]!] }, true)).toMatchObject({ openGraph: { images: [{ url: '/images/shop/share.jpg' }] } });
    expect(buildProductMetadata({ ...product, photos }, false)).toMatchObject({ openGraph: { images: [{ url: '/photos/p/a/1200.webp' }] } });
  });

  test('on the live site the item list leaves out sample products', () => {
    const items = [{ name: 'Stand-in', slug: 's', sample: true }, { name: 'Real', slug: 'r', sample: false }];
    expect(buildItemListJsonLd(items, mockState.baseUrl, true)).toHaveProperty('itemListElement', [
      { '@type': 'ListItem', position: 1, name: 'Real', url: 'https://argiva.test/products/r' },
    ]);
    expect(buildItemListJsonLd(items, mockState.baseUrl, false)?.itemListElement).toHaveLength(2);
    expect(buildItemListJsonLd([items[0]!], mockState.baseUrl, true)).toBeNull();
  });

  test('product JSON-LD carries real photos only, never a sample', () => {
    const photos = [photo({ sample: true }), photo({ src: '/photos/p/real/1200.webp' })];
    expect(buildProductJsonLd({ ...product, photos }, mockState.baseUrl)).toHaveProperty('image', ['https://argiva.test/photos/p/real/1200.webp']);
    expect(buildProductJsonLd({ ...product, photos: [photos[0]!] }, mockState.baseUrl)).not.toHaveProperty('image');
  });

  test('builds an item list of the pieces on a page, with no ratings', () => {
    expect(buildItemListJsonLd([{ name: 'A', slug: 'a', sample: false }], mockState.baseUrl, false)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      itemListElement: [{ '@type': 'ListItem', position: 1, name: 'A', url: 'https://argiva.test/products/a' }],
    });
  });

  test('builds product metadata from authored SEO fields and a canonical product URL', () => {
    expect(buildProductMetadata(product, false)).toMatchObject({
      title: 'Classic Curb Chain | ARGIVA Silvers',
      description: '₹2,500. A precision-crafted silver curb chain.',
      alternates: { canonical: '/products/classic-curb-silver-chain' },
      openGraph: {
        title: 'Classic Curb Chain | ARGIVA Silvers',
        description: '₹2,500. A precision-crafted silver curb chain.',
        url: '/products/classic-curb-silver-chain',
      },
    });
  });

  test('omits Product offers when no option has a price', () => {
    const unavailableProduct = {
      ...product,
      options: product.options.map((one) => ({ ...one, pricePaise: null })),
    };

    expect(buildProductJsonLd(unavailableProduct, mockState.baseUrl)).not.toHaveProperty('offers');
  });

  test('builds Product JSON-LD with INR offers only for options with a known price', () => {
    expect(buildProductJsonLd(product, mockState.baseUrl)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      description: product.description,
      url: 'https://argiva.test/products/classic-curb-silver-chain',
      brand: { '@type': 'Brand', name: 'ARGIVA Silvers' },
      offers: [
        {
          '@type': 'Offer',
          url: 'https://argiva.test/products/classic-curb-silver-chain',
          priceCurrency: 'INR',
          price: '123.45',
          availability: 'https://schema.org/InStock',
          itemCondition: 'https://schema.org/NewCondition',
        },
        {
          '@type': 'Offer',
          url: 'https://argiva.test/products/classic-curb-silver-chain',
          priceCurrency: 'INR',
          price: '150.00',
          availability: 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
        },
      ],
    });
  });

  test('builds Organization JSON-LD using the configured site URL and approved Instagram account', () => {
    expect(buildOrganizationJsonLd(mockState.baseUrl, 'https://www.instagram.com/argiva_silvers/')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'ARGIVA Silvers',
      url: 'https://argiva.test/',
      sameAs: ['https://www.instagram.com/argiva_silvers/'],
    });
  });

  test('uses the configured Instagram URL in Organization JSON-LD', () => {
    expect(buildOrganizationJsonLd(mockState.baseUrl, 'https://instagram.example/argiva')).toHaveProperty(
      'sameAs',
      ['https://instagram.example/argiva'],
    );
  });

  test('omits Organization sameAs when no Instagram URL is configured', () => {
    expect(buildOrganizationJsonLd(mockState.baseUrl)).not.toHaveProperty('sameAs');
  });

  test('builds BreadcrumbList JSON-LD with one-based positions and absolute URLs', () => {
    expect(
      buildBreadcrumbJsonLd(
        [
          { name: 'Home', path: '/' },
          { name: 'Collections', path: '/collections' },
          { name: 'Chains & Pendants', path: '/collections/chains-and-pendants' },
        ],
        mockState.baseUrl,
      ),
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: 'https://argiva.test/',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Collections',
          item: 'https://argiva.test/collections',
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'Chains & Pendants',
          item: 'https://argiva.test/collections/chains-and-pendants',
        },
      ],
    });
  });

  test('serializes JSON-LD without allowing data to close its script element', () => {
    expect(serializeJsonLd({ description: '</script><img src=x>' })).toBe(
      '{"description":"\\u003c/script\\u003e\\u003cimg src=x\\u003e"}',
    );
  });
});

describe('SEO route metadata', () => {
  test('lists storefront routes and stored policy routes in the sitemap', async () => {
    mockState.categories = [{ slug: 'chains-and-pendants' }];
    mockState.products = [{ slug: 'classic-curb-silver-chain', updatedAt: new Date('2026-12-01T00:00:00Z'), sample: false }];
    mockState.policySlugs = ['shipping', 'terms'];

    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls).toEqual(
      expect.arrayContaining([
        'https://argiva.test/',
        'https://argiva.test/collections',
        'https://argiva.test/collections/chains-and-pendants',
        'https://argiva.test/products/classic-curb-silver-chain',
        'https://argiva.test/policies/shipping',
        'https://argiva.test/policies/terms',
        'https://argiva.test/our-story',
        'https://argiva.test/faq',
        'https://argiva.test/contact',
        'https://argiva.test/shop',
        'https://argiva.test/links',
      ]),
    );
    expect(new Set(urls).size).toBe(urls.length);
    expect(entries.find((entry) => entry.url.endsWith('/classic-curb-silver-chain'))?.lastModified).toEqual(new Date('2026-12-01T00:00:00Z'));
    expect(entries.find((entry) => entry.url === 'https://argiva.test/collections')).toMatchObject({
      changeFrequency: 'weekly',
      priority: 0.8,
    });
  });

  test('leaves sample products out of the sitemap in production only', async () => {
    mockState.products = [{ slug: 'stand-in', updatedAt: new Date(), sample: true }];
    expect((await sitemap()).map((one) => one.url)).toContain('https://argiva.test/products/stand-in');
    mockState.appEnv = 'production';
    expect((await sitemap()).map((one) => one.url)).not.toContain('https://argiva.test/products/stand-in');
  });

  test('disallows crawling outside production and advertises the configured sitemap URL', () => {
    expect(robots()).toEqual({
      rules: { userAgent: '*', disallow: ['/', '/admin'] },
      sitemap: 'https://argiva.test/sitemap.xml',
    });
  });

  test('renders robots policy at request time using deployment configuration', () => {
    expect(robotsDynamic).toBe('force-dynamic');
  });

  test('allows crawling in production and advertises the configured sitemap URL', () => {
    mockState.appEnv = 'production';

    expect(robots()).toEqual({
      rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/search-suggestions'] },
      sitemap: 'https://argiva.test/sitemap.xml',
    });
  });
});
