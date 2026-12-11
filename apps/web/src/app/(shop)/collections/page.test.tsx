import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { catalogProduct, photo } from '../../../../test/shop-fixtures';
import { getCategories, getShopProducts } from '../../../lib/catalog';
import CollectionsPage from './page';

vi.mock('../../../lib/catalog', () => ({ getCategories: vi.fn(), getShopProducts: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const categories = [
  { id: 'category-1', name: 'Chains & Pendants', slug: 'chains-and-pendants', description: 'Category database description' },
  { id: 'category-2', name: 'Anklets — Our Heritage Collection', slug: 'anklets', description: 'Anklet database description' },
];

describe('CollectionsPage', () => {
  test('shows a picture tile for each collection, with its name and one line, and a tile for all silver', async () => {
    vi.mocked(getCategories).mockResolvedValue(categories);
    vi.mocked(getShopProducts).mockResolvedValue([
      catalogProduct({ categorySlug: 'chains-and-pendants', photo: photo({ alt: 'A chain on cloth' }) }),
    ]);
    render(await CollectionsPage());

    expect(screen.getByRole('heading', { level: 1, name: 'Find Your Everyday Silver.' })).toBeInTheDocument();
    const chains = screen.getByRole('link', { name: /Chains & Pendants/ });
    expect(chains).toHaveAttribute('href', '/collections/chains-and-pendants');
    expect(within(chains).getByRole('img', { name: 'A chain on cloth' })).toBeInTheDocument();
    expect(chains).toHaveTextContent('Silver chains and pendants that bring effortless elegance to everyday outfits and special occasions.');
    expect(chains).not.toHaveTextContent('Discover delicate details');
    const anklets = screen.getByRole('link', { name: /Anklets/ });
    expect(anklets).toHaveAttribute('href', '/collections/anklets');
    // No photo of its own yet: the opening picture of the collection stands in.
    expect(within(anklets).getByRole('img')).toHaveAttribute('src', expect.stringContaining('anklet'));
    expect(screen.getByRole('link', { name: /All silver/ })).toHaveAttribute('href', '/shop');
  });

  test('with no collections says they are being prepared', async () => {
    vi.mocked(getCategories).mockResolvedValue([]);
    vi.mocked(getShopProducts).mockResolvedValue([]);
    render(await CollectionsPage());
    expect(screen.getByText('Collections are being prepared. Please check back soon.')).toBeInTheDocument();
  });

  test('lists the lead collection first, then the rest as they come', async () => {
    vi.mocked(getCategories).mockResolvedValue(categories);
    vi.mocked(getShopProducts).mockResolvedValue([]);
    render(await CollectionsPage());
    const names = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(names.slice(0, 2)).toEqual(['/collections/anklets', '/collections/chains-and-pendants']);
  });

  test('leaves room under the header', () => {
    for (const file of ['page.module.css', '../../../components/catalog/listing.module.css']) {
      const css = readFileSync(join(__dirname, file), 'utf8');
      expect(/\.page\s*\{[^}]*padding-block:\s*var\(--argiva-space-7\)/.test(css)).toBe(true);
    }
  });
});
