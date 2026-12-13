import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CartProvider, useCart } from '../../../../components/cart/cart-context';
import { option, photo, productDetail } from '../../../../../test/shop-fixtures';
import { getProductPage, type CatalogProduct, type Category, type ProductPageData } from '../../../../lib/catalog';
import { notFound } from 'next/navigation';
import { getWhatsapp } from '../../../../server/shop-settings';
import { TAGLINE } from '../../../../lib/seo';
import ProductPage, { generateMetadata } from './page';

vi.mock('../../../../lib/catalog', () => ({
  getProductPage: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('../../../../server/shop-settings', () => ({
  getWhatsapp: vi.fn(),
}));

vi.mock('@argiva/config', () => ({
  getConfig: () => ({ baseUrl: 'https://argiva.test' }),
}));

const twenty = option({ id: 'size:chain-20', label: '20 inch', pricePaise: 210825, weightCentigrams: 1820, maxQuantity: 20 });
const twentyFour = option({ id: 'size:chain-24', label: '24 inch', pricePaise: 179900, weightCentigrams: 2800, maxQuantity: 8 });

const product = productDetail({
  id: 'product-chain',
  name: 'Classic Curb Silver Chain',
  slug: 'classic-curb-silver-chain',
  description: 'Precision-crafted sterling silver curb chain with secure lobster clasp.',
  searchTitle: 'Classic Curb Chain | ARGIVA Silvers',
  metaDescription: 'A precision-crafted silver curb chain.',
  careInstructions: 'Clean gently with a soft microfibre cloth.',
  returnEligibility: 'Replacement only for reported transit damage within 2 days with unboxing video.',
  category: { name: 'Chains & Pendants', slug: 'chains-and-pendants' },
  purity: '92.5',
  purityVerified: true,
  finish: 'plain',
  options: [twenty, twentyFour],
});

function pageData(p: typeof product, related: CatalogProduct[] = []): ProductPageData {
  return { product: p, related, collections: [{ id: 'cat-1', name: 'Chains & Pendants', slug: 'chains-and-pendants' } as Category] };
}

function CartCount() {
  const { totalCount } = useCart();
  return <p>Cart count: {totalCount}</p>;
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStructuredData(script: HTMLScriptElement): Record<string, unknown> {
  const parsed: unknown = JSON.parse(script.textContent ?? '{}');
  if (!isJsonRecord(parsed)) {
    throw new Error('Expected JSON-LD to be an object.');
  }
  return parsed;
}

async function renderProductPage() {
  const page = await ProductPage({
    params: Promise.resolve({ slug: product.slug }),
  });
  return render(
    <CartProvider>
      {page}
      <CartCount />
    </CartProvider>,
  );
}

describe('ProductPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(getProductPage).mockReset();
    vi.mocked(notFound).mockClear();
    vi.mocked(getProductPage).mockResolvedValue(pageData(product));
    vi.mocked(getWhatsapp).mockResolvedValue(null);
  });

  afterEach(cleanup);

  test('asks for the page data through getProductPage, for both the page and its metadata', async () => {
    await generateMetadata({ params: Promise.resolve({ slug: product.slug }) });
    await ProductPage({ params: Promise.resolve({ slug: product.slug }) });
    expect(getProductPage).toHaveBeenCalledWith(product.slug);
  });

  test('an unknown or draft piece is a 404 and its metadata says noindex', async () => {
    vi.mocked(getProductPage).mockResolvedValue(null);
    await expect(ProductPage({ params: Promise.resolve({ slug: 'nope' }) })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
    expect(await generateMetadata({ params: Promise.resolve({ slug: 'nope' }) })).toEqual({
      robots: { index: false, follow: false },
    });
  });

  test('lays the page out in order: breadcrumbs, gallery, summary, choice, Ask, buy bar, details, goes well with, brand foot', async () => {
    vi.mocked(getWhatsapp).mockResolvedValue({ number: '919876543210' });
    vi.mocked(getProductPage).mockResolvedValue(
      pageData(product, [productDetail({ id: 'p2', name: 'Other Chain', slug: 'other-chain', options: [twenty] })]),
    );
    const { container } = await renderProductPage();
    const nodes = [
      screen.getByRole('navigation', { name: 'Breadcrumb' }),
      screen.getByRole('img', { name: `${product.name} photograph coming soon` }),
      screen.getByRole('heading', { level: 1 }),
      screen.getByRole('group', { name: 'Choose a size' }),
      screen.getByRole('link', { name: 'Ask on WhatsApp' }),
      screen.getByRole('button', { name: 'Choose a size' }),
      screen.getByText("What's in it"),
      screen.getByRole('heading', { name: 'Goes well with this' }),
      screen.getByRole('heading', { name: TAGLINE, level: 2 }),
    ];
    for (let i = 1; i < nodes.length; i++) {
      expect(nodes[i - 1]!.compareDocumentPosition(nodes[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `node ${i}`).toBeTruthy();
    }
    expect(container.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(2);
  });

  test('leaves Goes well with out when the collection has no other pieces', async () => {
    await renderProductPage();
    expect(screen.queryByRole('heading', { name: 'Goes well with this' })).not.toBeInTheDocument();
  });

  test('offers Ask on WhatsApp with the product in the message when it is on', async () => {
    vi.mocked(getWhatsapp).mockResolvedValue({ number: '919876543210' });
    await renderProductPage();
    const link = screen.getByRole('link', { name: 'Ask on WhatsApp' });
    const message = `Hi ARGIVA, I have a question about ${product.name} (${product.slug.toUpperCase()}).`;
    expect(link).toHaveAttribute('href', `https://wa.me/919876543210?text=${encodeURIComponent(message)}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test('shows nothing about WhatsApp when it is off', async () => {
    const { container } = await renderProductPage();
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/WhatsApp/);
  });

  test('still shows the product, without the link, when the setting cannot be read', async () => {
    // getWhatsapp never throws: it answers null and logs.
    vi.mocked(getWhatsapp).mockResolvedValue(null);
    await renderProductPage();
    expect(screen.getByRole('heading', { level: 1, name: product.name })).toBeInTheDocument();
  });

  test('uses authored product SEO fields for page metadata', async () => {
    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: product.slug }),
    });

    expect(metadata).toMatchObject({
      title: product.searchTitle,
      description: `₹2,500. ${product.metaDescription}`,
      alternates: { canonical: `/products/${product.slug}` },
      openGraph: {
        title: product.searchTitle,
        description: `₹2,500. ${product.metaDescription}`,
        url: `/products/${product.slug}`,
      },
    });
  });

  test('renders Product and BreadcrumbList structured data', async () => {
    const { container } = await renderProductPage();
    const scripts = Array.from(container.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]'));
    const structuredData = scripts.map((script) => parseStructuredData(script));

    expect(structuredData).toHaveLength(2);
    expect(structuredData[0]).toMatchObject({
      '@type': 'Product',
      name: product.name,
      url: `https://argiva.test/products/${product.slug}`,
      offers: {
        '@type': 'AggregateOffer',
        lowPrice: '1799.00',
        highPrice: '2108.25',
        offers: [
          { priceCurrency: 'INR', price: '2108.25' },
          { priceCurrency: 'INR', price: '1799.00' },
        ],
      },
    });
    expect(structuredData[1]).toMatchObject({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { position: 1, name: 'Home', item: 'https://argiva.test/' },
        { position: 2, name: 'Collections', item: 'https://argiva.test/collections' },
        { position: 3, name: product.category.name },
        { position: 4, name: product.name },
      ],
    });
  });

  test('renders product facts and a placeholder when product photography is unavailable', async () => {
    await renderProductPage();

    expect(screen.getByRole('heading', { name: product.name, level: 1 })).toBeInTheDocument();
    expect(screen.getByText(product.description)).toBeInTheDocument();
    expect(screen.getByText(product.careInstructions!)).toBeInTheDocument();
    expect(screen.getByText(product.returnEligibility!)).toBeInTheDocument();
    expect(screen.getAllByText('925 sterling silver').length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: `${product.name} photograph coming soon` })).toBeInTheDocument();
  });

  test('starts with no size chosen, then updates price and weight when one is selected', async () => {
    const user = userEvent.setup();
    await renderProductPage();

    const summary = screen.getByRole('group', { name: `${product.name} summary` });
    expect(screen.getByRole('radio', { name: /20 inch/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /24 inch/ })).not.toBeChecked();
    expect(summary).toHaveTextContent('From ₹1,799');
    expect(screen.getByRole('button', { name: 'Choose a size' })).toBeEnabled();

    await user.click(screen.getByRole('radio', { name: /20 inch/ }));
    expect(summary).toHaveTextContent('₹2,108.25');
    expect(summary).toHaveTextContent('18.2 g');
    await user.click(screen.getByRole('radio', { name: /24 inch/ }));
    expect(summary).toHaveTextContent('₹1,799');
    expect(summary).toHaveTextContent('28 g');
    expect(screen.getByRole('button', { name: 'Add to bag' })).toBeEnabled();
  });

  test('shows every photo, and the word Sample on a sample photo', async () => {
    vi.mocked(getProductPage).mockResolvedValueOnce(pageData({
      ...product,
      photos: [photo({ alt: 'Front' }), photo({ alt: 'Worn', src: '/photos/p/b/1200.webp', sample: true })],
    }));
    await renderProductPage();

    expect(screen.getByRole('img', { name: 'Front' })).toHaveAttribute('loading', 'eager');
    expect(screen.getByRole('img', { name: 'Worn' })).toBeInTheDocument();
    expect(screen.getAllByText('Sample')).toHaveLength(1);
    expect(screen.queryByText('Photograph coming soon')).not.toBeInTheDocument();
  });

  test('shows the normal price struck through while an offer runs', async () => {
    vi.mocked(getProductPage).mockResolvedValueOnce(pageData({
      ...product,
      options: [{ ...twenty, pricePaise: 190000, wasPaise: 210825 }],
    }));
    const { container } = await renderProductPage();

    expect(container.querySelector('s')).toHaveTextContent('Was ₹2,108.25');
    expect(screen.getByRole('group', { name: 'Purchase' })).toHaveTextContent('₹1,900');
  });

  test('adds the selected option to the bag with its limit and the small photo', async () => {
    const user = userEvent.setup();
    vi.mocked(getProductPage).mockResolvedValueOnce(pageData({
      ...product,
      photo: photo(),
      options: [{ ...twentyFour, id: 'piece:chain-1', maxQuantity: 1 }],
    }));
    await renderProductPage();

    await user.click(screen.getByRole('button', { name: 'Add to bag' }));

    expect(await screen.findByText('Cart count: 1')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('argiva-cart')!)).toEqual([
      {
        variantId: 'piece:chain-1',
        productName: product.name,
        variantName: '24 inch',
        pricePaise: 179900,
        quantity: 1,
        imageUrl: '/photos/p/a/400.webp',
        maxQuantity: 1,
      },
    ]);
  });

  test('says the price is unavailable and prevents adding an unpriced option', async () => {
    vi.mocked(getProductPage).mockResolvedValueOnce(pageData({
      ...product,
      price: null,
      options: [{ ...twenty, pricePaise: null }],
    }));

    await renderProductPage();

    expect(screen.getByRole('status')).toHaveTextContent('Price unavailable');
    expect(screen.getByRole('button', { name: 'Price unavailable' })).toBeDisabled();
  });

  test('marks a sold-out size and starts on the one size that can be added', async () => {
    vi.mocked(getProductPage).mockResolvedValueOnce(pageData({
      ...product,
      options: [{ ...twenty, maxQuantity: 0 }, twentyFour],
    }));

    await renderProductPage();

    expect(screen.getByRole('radio', { name: /20 inch/ })).toHaveAccessibleName(/Sold out/);
    expect(screen.getByRole('radio', { name: /24 inch/ })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Add to bag' })).toBeEnabled();
  });

  test('opens with a disabled button when no size can be added', async () => {
    vi.mocked(getProductPage).mockResolvedValueOnce(pageData({
      ...product,
      options: [{ ...twenty, maxQuantity: 0 }, { ...twentyFour, maxQuantity: 0 }],
    }));

    await renderProductPage();

    expect(screen.getByRole('heading', { name: product.name, level: 1 })).toBeInTheDocument();
    expect(screen.getAllByText('Sold out').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  });

  test('shows availability instead of a price message when there are no sizes', async () => {
    vi.mocked(getProductPage).mockResolvedValueOnce(pageData({ ...product, price: null, options: [] }));

    await renderProductPage();

    expect(screen.getByText('No sizes are available right now.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  });
});
