import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { catalogProduct, photo } from '../../../../../test/shop-fixtures';
import { getCategoryBySlug, getProductsByCategory } from '../../../../lib/catalog';
import CollectionPage from './page';

vi.mock('../../../../lib/catalog', () => ({
  getCategoryBySlug: vi.fn(),
  getProductsByCategory: vi.fn(),
}));

afterEach(cleanup);

const category = {
  id: 'category-1',
  name: 'Chains & Pendants',
  slug: 'chains-and-pendants',
  description: 'Category description',
};

const products = [
  catalogProduct({
    id: 'product-1',
    name: 'Plain Chain',
    slug: 'plain-chain',
    price: { paise: 250000, wasPaise: null, from: false },
    purity: '92.5',
    purityVerified: true,
    finish: 'plain',
    weightCentigrams: 1250,
  }),
  catalogProduct({
    id: 'product-2',
    name: 'Oxidised Band',
    slug: 'oxidised-band',
    price: { paise: 180000, wasPaise: null, from: false },
    purity: '80',
    purityVerified: false,
    finish: 'oxidised',
  }),
];

describe('CollectionPage', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('renders collection heading, breadcrumbs, filters, and products', async () => {
    vi.mocked(getCategoryBySlug).mockResolvedValue(category);
    vi.mocked(getProductsByCategory).mockResolvedValue(products);

    render(await CollectionPage({ params: Promise.resolve({ slug: category.slug }) }));

    expect(screen.getByRole('heading', { name: category.name })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Silver chains and pendants that bring effortless elegance to everyday outfits and special occasions. Discover delicate details, versatile styles and pieces that feel distinctly yours.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
    expect(screen.getByRole('toolbar', { name: 'Product filters' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plain Chain' })).toHaveAttribute(
      'href',
      '/products/plain-chain',
    );
    expect(screen.getByRole('link', { name: 'Oxidised Band' })).toBeInTheDocument();
  });

  test('shows a clear-filter recovery when active filters return no products', async () => {
    vi.mocked(getCategoryBySlug).mockResolvedValue(category);
    vi.mocked(getProductsByCategory).mockResolvedValue(products);

    render(await CollectionPage({ params: Promise.resolve({ slug: category.slug }) }));

    fireEvent.click(screen.getByRole('button', { name: '92.5' }));
    fireEvent.click(screen.getByRole('button', { name: 'Oxidised' }));

    expect(screen.getByText('No products match these filters.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('link', { name: 'Plain Chain' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Oxidised Band' })).toBeInTheDocument();
  });

  test('shows an explicit empty collection message when there are no products', async () => {
    vi.mocked(getCategoryBySlug).mockResolvedValue(category);
    vi.mocked(getProductsByCategory).mockResolvedValue([]);

    render(await CollectionPage({ params: Promise.resolve({ slug: category.slug }) }));

    expect(screen.getByText('There are no products in this collection yet.')).toBeInTheDocument();
  });

  test('hides the price filter when no price is known', async () => {
    vi.mocked(getCategoryBySlug).mockResolvedValue(category);
    vi.mocked(getProductsByCategory).mockResolvedValue(products.map((p) => ({ ...p, price: null })));

    render(await CollectionPage({ params: Promise.resolve({ slug: category.slug }) }));

    expect(screen.queryByRole('group', { name: 'Price range in rupees' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Price unavailable')).toHaveLength(2);
  });

  test('hides an unpriced product once a maximum price is set', async () => {
    vi.mocked(getCategoryBySlug).mockResolvedValue(category);
    vi.mocked(getProductsByCategory).mockResolvedValue([products[0]!, { ...products[1]!, price: null }]);

    render(await CollectionPage({ params: Promise.resolve({ slug: category.slug }) }));
    fireEvent.change(screen.getByRole('spinbutton', { name: /Maximum price/ }), { target: { value: '999999' } });

    expect(screen.getByRole('link', { name: 'Plain Chain' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Oxidised Band' })).not.toBeInTheDocument();
  });

  test('shows "From", the normal price struck through, the weight and the photo on a card', async () => {
    vi.mocked(getCategoryBySlug).mockResolvedValue(category);
    vi.mocked(getProductsByCategory).mockResolvedValue([
      { ...products[0]!, price: { paise: 199000, wasPaise: 250000, from: true }, photo: photo() },
    ]);

    const { container } = render(await CollectionPage({ params: Promise.resolve({ slug: category.slug }) }));

    expect(container.querySelector('article')).toHaveTextContent('From ₹1,990');
    expect(container.querySelector('article s')).toHaveTextContent('Was ₹2,500');
    expect(screen.getByText('12.5 g · Plain')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'A plain chain on a dark cloth' })).toHaveAttribute('srcset', expect.stringContaining('400w'));
  });

  test('leaves the weight out when the product does not show it', async () => {
    vi.mocked(getCategoryBySlug).mockResolvedValue(category);
    vi.mocked(getProductsByCategory).mockResolvedValue([products[1]!]);

const { container } = render(await CollectionPage({ params: Promise.resolve({ slug: category.slug }) }));

    expect(container.querySelector('article')).toHaveTextContent(/Oxidised/);
    expect(container.querySelector('article')).not.toHaveTextContent(/\d g/);
  });

  test('filters on the price now', async () => {
    vi.mocked(getCategoryBySlug).mockResolvedValue(category);
    vi.mocked(getProductsByCategory).mockResolvedValue([
      { ...products[0]!, price: { paise: 150000, wasPaise: 250000, from: false } },
      products[1]!,
    ]);

    render(await CollectionPage({ params: Promise.resolve({ slug: category.slug }) }));
    fireEvent.change(screen.getByRole('spinbutton', { name: /Maximum price/ }), { target: { value: '1600' } });

    expect(screen.getByRole('link', { name: 'Plain Chain' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Oxidised Band' })).not.toBeInTheDocument();
  });
});
