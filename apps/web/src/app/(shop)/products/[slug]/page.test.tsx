import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CartProvider, useCart } from '../../../../components/cart/cart-context';
import { option, photo, productDetail } from '../../../../../test/shop-fixtures';
import { getProductBySlug } from '../../../../lib/catalog';
import { getWhatsapp } from '../../../../server/shop-settings';
import ProductPage, { generateMetadata } from './page';

vi.mock('../../../../lib/catalog', () => ({
  getProductBySlug: vi.fn(),
}));

const requests = vi.hoisted(() => [] as Map<string, unknown>[]);

// Outside a server render `cache` does nothing; a page asks for the product twice (metadata, then the page).
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    cache: <A extends unknown[], R>(fn: (...args: A) => R) => {
      const seen = new Map<string, R>();
      requests.push(seen);
      return (...args: A): R => {
        const key = JSON.stringify(args);
        if (!seen.has(key)) seen.set(key, fn(...args));
        return seen.get(key) as R;
      };
    },
  };
});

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
    // A new request: nothing remembered.
    for (const seen of requests) seen.clear();
    vi.mocked(getProductBySlug).mockReset();
    vi.mocked(getProductBySlug).mockResolvedValue(product);
    vi.mocked(getWhatsapp).mockResolvedValue(null);
  });

  afterEach(cleanup);

  test('reads the product once for the page and its metadata', async () => {
    await generateMetadata({ params: Promise.resolve({ slug: product.slug }) });
    await ProductPage({ params: Promise.resolve({ slug: product.slug }) });
    expect(getProductBySlug).toHaveBeenCalledTimes(1);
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
      offers: [
        { priceCurrency: 'INR', price: '2108.25' },
        { priceCurrency: 'INR', price: '1799.00' },
      ],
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
    expect(screen.getByText(/records a video of the product packaging process/i)).toBeInTheDocument();
    expect(screen.getByText('925 sterling silver')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: `${product.name} photograph coming soon` })).toBeInTheDocument();
  });

  test('updates price and weight when a different size is selected', async () => {
    const user = userEvent.setup();
    await renderProductPage();

    expect(screen.getByRole('group', { name: 'Purchase' })).toHaveTextContent('₹2,108.25');
    expect(screen.getByText('Weight').parentElement).toHaveTextContent('18.2 g');
    await user.click(screen.getByRole('radio', { name: /24 inch/ }));

    expect(screen.getByRole('group', { name: 'Purchase' })).toHaveTextContent('₹1,799');
    expect(screen.getByText('Weight').parentElement).toHaveTextContent('28 g');
  });

  test('shows every photo, and the word Sample on a sample photo', async () => {
    vi.mocked(getProductBySlug).mockResolvedValueOnce({
      ...product,
      photos: [photo({ alt: 'Front' }), photo({ alt: 'Worn', src: '/photos/p/b/1200.webp', sample: true })],
    });
    await renderProductPage();

    expect(screen.getByRole('img', { name: 'Front' })).toHaveAttribute('loading', 'eager');
    expect(screen.getByRole('img', { name: 'Worn' })).toBeInTheDocument();
    expect(screen.getAllByText('Sample')).toHaveLength(1);
    expect(screen.queryByText('Photograph coming soon')).not.toBeInTheDocument();
  });

  test('shows the normal price struck through while an offer runs', async () => {
    vi.mocked(getProductBySlug).mockResolvedValueOnce({
      ...product,
      options: [{ ...twenty, pricePaise: 190000, wasPaise: 210825 }],
    });
    const { container } = await renderProductPage();

    expect(container.querySelector('s')).toHaveTextContent('Was ₹2,108.25');
    expect(screen.getByRole('group', { name: 'Purchase' })).toHaveTextContent('₹1,900');
  });

  test('adds the selected option to the bag with its limit and the small photo', async () => {
    const user = userEvent.setup();
    vi.mocked(getProductBySlug).mockResolvedValueOnce({
      ...product,
      photo: photo(),
      options: [{ ...twentyFour, id: 'piece:chain-1', maxQuantity: 1 }],
    });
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
    vi.mocked(getProductBySlug).mockResolvedValueOnce({
      ...product,
      price: null,
      options: [{ ...twenty, pricePaise: null }],
    });

    await renderProductPage();

    expect(screen.getByRole('status')).toHaveTextContent('Price unavailable');
    expect(screen.getByRole('button', { name: 'Add to bag' })).toBeDisabled();
  });

  test('marks a sold-out size and starts on one that can be added', async () => {
    vi.mocked(getProductBySlug).mockResolvedValueOnce({
      ...product,
      options: [{ ...twenty, maxQuantity: 0 }, twentyFour],
    });

    await renderProductPage();

    expect(screen.getByRole('radio', { name: /20 inch/ })).toHaveAccessibleName(/Sold out/);
    expect(screen.getByRole('radio', { name: /24 inch/ })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Add to bag' })).toBeEnabled();
  });

  test('opens with a disabled button when no size can be added', async () => {
    vi.mocked(getProductBySlug).mockResolvedValueOnce({
      ...product,
      options: [{ ...twenty, maxQuantity: 0 }, { ...twentyFour, maxQuantity: 0 }],
    });

    await renderProductPage();

    expect(screen.getByRole('heading', { name: product.name, level: 1 })).toBeInTheDocument();
    expect(screen.getAllByText('Sold out').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  });

  test('shows availability instead of a price message when there are no sizes', async () => {
    vi.mocked(getProductBySlug).mockResolvedValueOnce({ ...product, price: null, options: [] });

    await renderProductPage();

    expect(screen.getByText('No sizes are available right now.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to bag' })).toBeDisabled();
  });
});
