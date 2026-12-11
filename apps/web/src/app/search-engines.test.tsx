import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { catalogProduct } from '../../test/shop-fixtures';
import { CartProvider } from '../components/cart/cart-context';
import { ToastProvider } from '../components/shop/toast';
import { getWhatsapp } from '../server/shop-settings';
import * as collection from './(shop)/collections/[slug]/page';
import * as collections from './(shop)/collections/page';
import * as contact from './(shop)/contact/page';
import * as faq from './(shop)/faq/page';
import * as links from './(shop)/links/page';
import * as ourStory from './(shop)/our-story/page';
import * as home from './(shop)/page';
import * as policy from './(shop)/policies/[slug]/page';
import * as search from './(shop)/search/page';
import * as shop from './(shop)/shop/page';

const settings = vi.hoisted(() => ({ appEnv: 'production', baseUrl: 'https://argiva.test', instagramUrl: 'https://instagram.example/argiva' }));
const categories = vi.hoisted(() =>
  (
    [
      ['Chains & Pendants', 'chains-and-pendants'],
      ['Earrings', 'earrings'],
      ['Bangles & Bracelets', 'bangles-and-bracelets'],
      ['Anklets — Our Heritage Collection', 'anklets'],
      ['Rings', 'rings'],
      ['Silver Gifting', 'silver-gifting'],
    ] as const
  ).map(([name, slug]) => ({ id: slug, name, slug, description: null })),
);
const products = vi.hoisted(() => ({ list: [] as unknown[] }));

vi.mock('@argiva/config', () => ({ getConfig: () => settings }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/',
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('../lib/catalog', () => ({
  getCategories: vi.fn(() => Promise.resolve(categories)),
  getShopProducts: vi.fn(() => Promise.resolve(products.list)),
  getProductsBySlug: vi.fn(() => Promise.resolve(products.list)),
  getSearchProducts: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../lib/policies', () => ({
  getPolicyBySlug: vi.fn((slug: string) =>
    Promise.resolve(
      slug === 'shipping'
        ? { title: 'Shipping Policy', status: 'draft', content: [{ type: 'heading', text: 'Delivery' }, { type: 'paragraph', text: 'We deliver across India.' }] }
        : slug === 'terms'
          ? { title: 'Terms & Conditions', status: 'draft', content: [{ type: 'paragraph', text: 'Details coming soon.' }] }
          : null,
    ),
  ),
}));
vi.mock('../server/shop-settings', () => ({ getWhatsapp: vi.fn(() => Promise.resolve(null)) }));

afterEach(() => {
  cleanup();
  products.list = [];
});

const show = (page: React.ReactNode) =>
  render(
    <CartProvider>
      <ToastProvider>{page}</ToastProvider>
    </CartProvider>,
  );
const params = (slug: string) => ({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) });

describe('each page names its own address and has its own words', () => {
  test('every page', async () => {
    const found = [
      ['/', home.metadata],
      ['/collections', collections.metadata],
      ['/shop', await shop.generateMetadata({ searchParams: Promise.resolve({ silver: '80', show: '48' }) })],
      ['/our-story', ourStory.metadata],
      ['/faq', faq.metadata],
      ['/contact', contact.metadata],
      ['/links', links.metadata],
      ['/policies/shipping', await policy.generateMetadata(params('shipping'))],
      ...(await Promise.all(categories.map(async ({ slug }) => [`/collections/${slug}`, await collection.generateMetadata(params(slug))] as const))),
    ] as const;
    for (const [path, metadata] of found) {
      expect(metadata.alternates?.canonical, path).toBe(path);
      expect(metadata.openGraph?.images, path).toEqual([expect.objectContaining({ url: '/images/shop/share.jpg' })]);
      expect(metadata.description, path).toBeTruthy();
      expect(metadata.robots, path).toBeUndefined();
    }
    expect(new Set(found.map(([, metadata]) => metadata.description)).size).toBe(found.length);
    // The home page keeps the site's own title.
    expect(new Set(found.slice(1).map(([, metadata]) => metadata.title)).size).toBe(found.length - 1);
  });

  test('a collection uses its brand wording, and a missing page is not for search engines', async () => {
    expect((await collection.generateMetadata(params('rings'))).description).toMatch(/^Small details can make a statement/);
    expect((await collection.generateMetadata(params('nope'))).robots).toEqual({ index: false, follow: false });
    expect((await policy.generateMetadata(params('nope'))).robots).toEqual({ index: false, follow: false });
  });

  test('a gift list has its own title and keeps the shop address', async () => {
    const metadata = await shop.generateMetadata({ searchParams: Promise.resolve({ for: 'mother' }) });
    expect(metadata.title).toBe('Gifts for your mother');
    expect(metadata.alternates?.canonical).toBe('/shop');
  });

  test('search is not indexed and names no address', () => {
    expect(search.generateMetadata().robots).toEqual({ index: false, follow: true });
    expect(search.generateMetadata().alternates).toBeUndefined();
  });

  test('search links are not followed outside production', () => {
    settings.appEnv = 'staging';
    try {
      expect(search.generateMetadata().robots).toEqual({ index: false, follow: false });
    } finally {
      settings.appEnv = 'production';
    }
  });

  test('a policy that only says details are coming is described by its title', async () => {
    expect((await policy.generateMetadata(params('terms'))).description).toBe('Terms & Conditions');
  });

  test('the links page heads its new pieces with the home page words', async () => {
    products.list = [catalogProduct({ id: 'p1', slug: 'p1' })];
    show(await links.default());
    expect(screen.getByRole('heading', { name: 'Find your everyday silver.' })).toBeInTheDocument();
  });
});

describe('collection structured data', () => {
  interface JsonLd {
    '@type': string;
    itemListElement: { name: string }[];
  }
  const scripts = (container: HTMLElement) =>
    [...container.querySelectorAll('script[type="application/ld+json"]')].map((script) => JSON.parse(script.textContent) as JsonLd);

  test('lists the breadcrumb and only the pieces on the page', async () => {
    products.list = Array.from({ length: 30 }, (_, index) => catalogProduct({ id: `p${index}`, slug: `p${index}`, name: `Piece ${String(index).padStart(2, '0')}` }));
    const { container } = show(await collection.default(params('rings')));
    const [crumbs, list] = scripts(container) as [JsonLd, JsonLd];
    expect(crumbs.itemListElement.map((one) => one.name)).toEqual(['Home', 'Collections', 'Rings']);
    expect(list['@type']).toBe('ItemList');
    expect(list.itemListElement).toHaveLength(24);
    expect(list.itemListElement[0]).toEqual({ '@type': 'ListItem', position: 1, name: 'Piece 00', url: 'https://argiva.test/products/p0' });
    expect(JSON.stringify(list)).not.toMatch(/rating|review/i);
    expect(screen.getByRole('link', { name: 'Show 6 more' })).toHaveAttribute('href', '/collections/rings?show=48');
  });

  test('has no item list for an empty collection', async () => {
    const { container } = show(await collection.default(params('rings')));
    expect(scripts(container).map((one) => one['@type'])).toEqual(['BreadcrumbList']);
  });
});

describe('the links page', () => {
  test('shows the name, tagline, newest six, collections and Instagram', async () => {
    products.list = Array.from({ length: 8 }, (_, index) => catalogProduct({ id: `p${index}`, slug: `p${index}`, name: `Piece ${index}`, publishedAt: new Date(2026, 0, index + 1) }));
    show(await links.default());
    expect(screen.getByRole('heading', { level: 1, name: 'ARGIVA Silvers' })).toBeInTheDocument();
    expect(screen.getByText('Modern Silver. Timeless Stories.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Piece 7' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Piece 1' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Anklets' })).toHaveAttribute('href', '/collections/anklets');
    expect(screen.getByRole('link', { name: /Instagram/ })).toHaveAttribute('href', 'https://instagram.example/argiva');
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).not.toBeInTheDocument();
  });

  test('offers WhatsApp when it is switched on', async () => {
    vi.mocked(getWhatsapp).mockResolvedValueOnce({ number: '910000000000' });
    show(await links.default());
    expect(screen.getByRole('link', { name: /WhatsApp/ })).toBeInTheDocument();
  });
});
