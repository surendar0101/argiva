import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { catalogProduct, option } from '../../../test/shop-fixtures';
import type { CatalogProduct } from '../../lib/catalog';
import type { ShopQuery } from '../../lib/shop-view';
import { CartProvider } from '../cart/cart-context';
import { ToastProvider } from '../shop/toast';
import { Listing } from './listing';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
afterEach(cleanup);

const base: ShopQuery = { inStock: false, sort: 'new', show: 24 };
const rupees = (n: number, over: Partial<CatalogProduct> = {}) =>
  catalogProduct({ id: `p${n}`, name: `Piece ${n}`, slug: `piece-${n}`, price: { paise: n * 100, wasPaise: null, from: false }, options: [option({ pricePaise: n * 100 })], ...over });

function show(products: CatalogProduct[], query: Partial<ShopQuery> = {}, over: { collections?: boolean; empty?: string } = {}) {
  return render(
    <CartProvider>
      <ToastProvider>
        <Listing
          title="All silver"
          intro="Every silver piece in the shop."
          products={products}
          query={{ ...base, ...query }}
          basePath="/shop"
          showCollections={over.collections ?? true}
          emptyMessage={over.empty ?? 'Our silver is being prepared. Please check back soon.'}
        />
      </ToastProvider>
    </CartProvider>,
  );
}

describe('Listing', () => {
  test('shows the title, the line, the count and a tile for each product', () => {
    show([rupees(500), rupees(900)]);
    expect(screen.getByRole('heading', { level: 1, name: 'All silver' })).toBeInTheDocument();
    expect(screen.getByText('Every silver piece in the shop.')).toBeInTheDocument();
    expect(screen.getByText('2 products')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Piece 500' })).toHaveAttribute('href', '/products/piece-500');
    expect(screen.getByRole('button', { name: 'Filter and sort' })).toBeInTheDocument();
  });

  test('tile names are the next heading level under the title, so none is skipped', () => {
    show([rupees(500)]);
    expect(screen.getByRole('heading', { level: 2, name: 'Piece 500' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });

  test('says "1 product" for one', () => {
    show([rupees(500)]);
    expect(screen.getByText('1 product')).toBeInTheDocument();
  });

  test('applies the filters from the address, server side', () => {
    show([rupees(500), rupees(900)], { maxRupees: 600 });
    expect(screen.getByRole('link', { name: 'Piece 500' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Piece 900' })).not.toBeInTheDocument();
  });

  test('filters in force show as chips, each a link that removes only that filter', () => {
    show([rupees(500, { purity: '80' })], { silver: '80', maxRupees: 1000, giftFor: 'mother' });
    const chips = screen.getByRole('list', { name: 'Filters applied' });
    const silver = within(chips).getByRole('link', { name: 'Remove filter: 80% silver' });
    expect(silver).toHaveAttribute('href', '/shop?max=1000&for=mother');
    expect(within(chips).getByRole('link', { name: 'Remove filter: Up to ₹1,000' })).toHaveAttribute('href', '/shop?silver=80&for=mother');
  });

  test('a page with no filter shows no chips', () => {
    show([rupees(500)]);
    expect(screen.queryByRole('list', { name: 'Filters applied' })).not.toBeInTheDocument();
  });

  test('nothing found says so and offers to clear the filters, keeping who the gift is for', () => {
    show([rupees(500)], { maxRupees: 100, giftFor: 'mother' });
    expect(screen.getByText('Nothing matches yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Clear filters' })).toHaveAttribute('href', '/shop?for=mother');
    expect(screen.getByRole('link', { name: 'Remove filter: Up to ₹100' })).toBeInTheDocument();
  });

  test('an empty shop with a filter in force still opens, and the filter can be removed', () => {
    show([], { maxRupees: 1000 });
    expect(screen.getByRole('heading', { level: 1, name: 'All silver' })).toBeInTheDocument();
    expect(screen.getByText('Nothing matches yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Remove filter: Up to ₹1,000' })).toHaveAttribute('href', '/shop');
  });

  test('an empty list with no filters says it is being prepared', () => {
    show([], {}, { empty: 'There are no products in this collection yet.' });
    expect(screen.getByText('There are no products in this collection yet.')).toBeInTheDocument();
    expect(screen.queryByText('Nothing matches yet.')).not.toBeInTheDocument();
  });

  test('offers the next 24 when there are more, and says how many are shown', () => {
    const many = Array.from({ length: 30 }, (_, i) => rupees(100 + i));
    show(many);
    expect(screen.getByText('Showing 24 of 30 products')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(24);
    expect(screen.getByRole('link', { name: 'Show 6 more' })).toHaveAttribute('href', '/shop?show=48');
  });

  test('the sort comes from the address', () => {
    show([rupees(500), rupees(100)], { sort: 'price-up' });
    const names = screen.getAllByRole('article').map((one) => within(one).getByRole('link').textContent);
    expect(names).toEqual(['Piece 100', 'Piece 500']);
  });
});
