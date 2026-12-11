import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { catalogProduct, photo } from '../../../../../test/shop-fixtures';
import { getCategories, getProductsBySlug } from '../../../../lib/catalog';
import { CartProvider } from '../../../../components/cart/cart-context';
import { ToastProvider } from '../../../../components/shop/toast';
import CollectionPage from './page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('../../../../lib/catalog', () => ({
  getCategories: vi.fn(),
  getProductsBySlug: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const category = { id: 'category-1', name: 'Chains & Pendants', slug: 'chains-and-pendants', description: 'Category description' };
const products = [
  catalogProduct({ id: 'product-1', name: 'Plain Chain', slug: 'plain-chain', price: { paise: 250000, wasPaise: null, from: false }, purity: '92.5', purityVerified: true, finish: 'plain', weightCentigrams: 1250 }),
  catalogProduct({ id: 'product-2', name: 'Oxidised Band', slug: 'oxidised-band', price: { paise: 180000, wasPaise: null, from: false }, purity: '80', purityVerified: false, finish: 'oxidised' }),
];

async function open(list = products, searchParams: Record<string, string | string[] | undefined> = {}, slug = category.slug) {
  vi.mocked(getCategories).mockResolvedValue([category]);
  vi.mocked(getProductsBySlug).mockResolvedValue(list);
  const page = await CollectionPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(searchParams) });
  return render(
    <CartProvider>
      <ToastProvider>{page}</ToastProvider>
    </CartProvider>,
  );
}

describe('CollectionPage', () => {
  test('renders the heading, the description, breadcrumbs, the filter button and the products', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: category.name })).toBeInTheDocument();
    expect(screen.getByText(/Silver chains and pendants that bring effortless elegance/)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filter and sort' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plain Chain' })).toHaveAttribute('href', '/products/plain-chain');
    expect(screen.getByRole('link', { name: 'Oxidised Band' })).toBeInTheDocument();
  });

  test('answers 404 for a collection that does not exist', async () => {
    vi.mocked(getCategories).mockResolvedValue([category]);
    vi.mocked(getProductsBySlug).mockResolvedValue([]);
    await expect(CollectionPage({ params: Promise.resolve({ slug: 'nope' }), searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  test('filters from the address, and shows a chip that takes the filter off', async () => {
    await open(products, { finish: 'oxidised' });
    expect(screen.queryByRole('link', { name: 'Plain Chain' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Remove filter: Oxidised' })).toHaveAttribute('href', '/collections/chains-and-pendants');
  });

  test('does not offer the collection choice, and ignores a collection in the address', async () => {
    await open(products, { collection: 'rings' });
    expect(screen.getByRole('link', { name: 'Plain Chain' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Remove filter: / })).not.toBeInTheDocument();
  });

  test('nothing found offers to clear the filters', async () => {
    await open(products, { silver: '60' });
    expect(screen.getByText('Nothing matches yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Clear filters' })).toHaveAttribute('href', '/collections/chains-and-pendants');
  });

  test('says so when the collection has no products', async () => {
    await open([]);
    expect(screen.getByText('There are no products in this collection yet.')).toBeInTheDocument();
  });

  test('leaves the price filter out when no price is known, and says "Price unavailable"', async () => {
    await open(products.map((p) => ({ ...p, price: null })));
    expect(screen.getAllByText('Price unavailable')).toHaveLength(2);
  });

  test('a card shows "From", the normal price struck through, the weight and the photo', async () => {
    const { container } = await open([{ ...products[0]!, price: { paise: 199000, wasPaise: 250000, from: true }, photo: photo() }]);
    expect(container.querySelector('article')).toHaveTextContent('From ₹1,990');
    expect(container.querySelector('article s')).toHaveTextContent('Was ₹2,500');
    expect(screen.getByText('925 sterling silver, 12.5 g')).toBeInTheDocument();
  });
});
