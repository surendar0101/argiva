import { cleanup, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@argiva/ui';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { catalogProduct, option } from '../../../../test/shop-fixtures';
import { getCategories, getSearchProducts } from '../../../lib/catalog';
import { RECENT_KEY } from '../../../lib/recent-searches';
import { MOST_SHOWN } from '../../../lib/shop-view';
import { getWhatsapp } from '../../../server/shop-settings';
import { CartProvider } from '../../../components/cart/cart-context';
import SearchPage from './page';

vi.mock('../../../lib/catalog', () => ({
  getSearchProducts: vi.fn(),
  getCategories: vi.fn(() => Promise.resolve([{ id: 'c1', name: 'Rings', slug: 'rings', description: null }])),
}));

vi.mock('../../../server/shop-settings', () => ({ getWhatsapp: vi.fn(() => Promise.resolve(null)) }));

const searchResult = catalogProduct({
  id: 'product-chain',
  name: 'Classic Curb Silver Chain',
  slug: 'classic-curb-silver-chain',
  price: { paise: 210825, wasPaise: null, from: false },
  options: [option({ pricePaise: 210825 })],
});

async function renderSearch(query?: string) {
  const page = await SearchPage({
    searchParams: Promise.resolve(query === undefined ? {} : { q: query }),
  });
  render(<CartProvider><ThemeProvider themeId="quiet-luxury">{page}</ThemeProvider></CartProvider>);
}

describe('SearchPage', () => {
  afterEach(cleanup);

  test('shows matching products for the submitted query', async () => {
    vi.mocked(getSearchProducts).mockResolvedValueOnce([searchResult]);

    await renderSearch('curb');

    expect(screen.getByRole('searchbox', { name: 'Search products' })).toHaveValue('curb');
    expect(screen.getByRole('link', { name: 'Classic Curb Silver Chain' })).toHaveAttribute(
      'href',
      '/products/classic-curb-silver-chain',
    );
    expect(getSearchProducts).toHaveBeenCalledWith('curb');
  });

  test('tile names are the next heading level under the title, so none is skipped', async () => {
    vi.mocked(getSearchProducts).mockResolvedValueOnce([searchResult]);

    await renderSearch('curb');

    expect(screen.getByRole('heading', { level: 2, name: 'Classic Curb Silver Chain' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });

  test('loads the first row of pictures at once and the rest when they come near', async () => {
    const photo = { src: '/p.webp', srcSet: '/p.webp 400w', alt: 'A piece', width: 900, height: 900, sample: false };
    vi.mocked(getSearchProducts).mockResolvedValueOnce(
      Array.from({ length: 6 }, (_, i) => catalogProduct({ id: `p${i}`, slug: `p${i}`, name: `Piece ${i}`, photo })),
    );

    await renderSearch('piece');

    expect(screen.getAllByRole('img', { name: 'A piece' }).map((img) => img.getAttribute('loading'))).toEqual(['eager', 'eager', 'lazy', 'lazy', 'lazy', 'lazy']);
  });

  test('prompts shoppers to enter a query without fetching the full catalog', async () => {
    await renderSearch();

    expect(screen.getByText(/enter a product name, finish, silver composition or code/i)).toBeInTheDocument();
    expect(getSearchProducts).not.toHaveBeenCalled();
  });

  test('says nothing was found, offers the collections, and WhatsApp only when it is on', async () => {
    vi.mocked(getSearchProducts).mockResolvedValue([]);

    await renderSearch('unknown');
    expect(screen.getByRole('heading', { name: 'Nothing found for “unknown”.' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Nothing found for “unknown”.');
    expect(screen.getByRole('link', { name: 'Rings' })).toHaveAttribute('href', '/collections/rings');
    expect(screen.queryByRole('link', { name: 'Ask on WhatsApp' })).not.toBeInTheDocument();

    cleanup();
    vi.mocked(getWhatsapp).mockResolvedValueOnce({ number: '919876543210' });
    await renderSearch('unknown');
    expect(screen.getByRole('link', { name: 'Ask on WhatsApp' })).toBeInTheDocument();
    expect(getCategories).toHaveBeenCalled();
    vi.mocked(getSearchProducts).mockReset();
  });

  test('offers the suggested words before anything is searched', async () => {
    await renderSearch();

    expect(screen.getByRole('link', { name: 'jhumkas' })).toHaveAttribute('href', '/search?q=jhumkas');
  });

  test('says how many were found and remembers the search that was submitted', async () => {
    localStorage.clear();
    vi.mocked(getSearchProducts).mockResolvedValueOnce([searchResult]);

    await renderSearch('curb');

    expect(screen.getByRole('status')).toHaveTextContent('1 piece for “curb”');
    expect(JSON.parse(localStorage.getItem(RECENT_KEY)!)).toEqual(['curb']);
  });

  test('says when it shows only the first of many', async () => {
    vi.mocked(getSearchProducts).mockResolvedValueOnce(Array.from({ length: MOST_SHOWN }, (_, i) => catalogProduct({ id: `p${i}`, slug: `p${i}`, name: `Piece ${i}` })));

    await renderSearch('piece');

    expect(screen.getByRole('status')).toHaveTextContent('The first 240 pieces for “piece”');
  });

  test('shows a result whose price is unavailable', async () => {
    vi.mocked(getSearchProducts).mockResolvedValueOnce([{ ...searchResult, price: null }]);

    await renderSearch('curb');

    expect(screen.getByText('Price unavailable')).toBeInTheDocument();
  });
});
