import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { catalogProduct } from '../../../../test/shop-fixtures';
import { getShopProducts } from '../../../lib/catalog';
import { CartProvider } from '../../../components/cart/cart-context';
import { ToastProvider } from '../../../components/shop/toast';
import ShopPage from './page';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../../lib/catalog', () => ({ getShopProducts: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const products = [
  catalogProduct({ id: 'a', name: 'Moon Ring', slug: 'moon-ring', categorySlug: 'rings', categoryName: 'Rings', finish: 'plain' }),
  catalogProduct({ id: 'b', name: 'Dusk Anklet', slug: 'dusk-anklet', categorySlug: 'anklets', categoryName: 'Anklets', finish: 'oxidised' }),
];

async function open(searchParams: Record<string, string | string[] | undefined> = {}, list = products) {
  vi.mocked(getShopProducts).mockResolvedValue(list);
  const page = await ShopPage({ searchParams: Promise.resolve(searchParams) });
  return render(
    <CartProvider>
      <ToastProvider>{page}</ToastProvider>
    </CartProvider>,
  );
}

describe('ShopPage', () => {
  test.each([
    [{ for: 'mother' }, 'Gifts for your mother'],
    [{ for: 'sister' }, 'Gifts for your sister'],
    [{ for: 'friend' }, 'Gifts for your friend'],
    [{ for: 'myself' }, 'A gift for yourself'],
    [{ for: 'stranger' }, 'All silver'],
    [{}, 'All silver'],
  ])('%j is headed %s', async (searchParams, heading) => {
    await open(searchParams);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(heading);
  });

  test('lists every collection\'s products and offers the collection choice', async () => {
    await open();
    expect(screen.getByRole('link', { name: 'Moon Ring' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dusk Anklet' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    expect(screen.getByRole('combobox', { name: 'Collection' })).toBeInTheDocument();
  });

  test('the collection in the address narrows it, with a chip named for the collection', async () => {
    await open({ collection: 'rings' });
    expect(screen.queryByRole('link', { name: 'Dusk Anklet' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Remove filter: Rings' })).toHaveAttribute('href', '/shop');
  });

  test('the occasion compares exact names', async () => {
    await open({ occasion: 'wedding' }, [catalogProduct({ name: 'Bridal Chain', occasions: ['Wedding'] })]);
    expect(screen.getByText('Nothing matches yet.')).toBeInTheDocument();
  });

  test('an empty shop with a maximum price opens', async () => {
    await open({ max: '1000' }, []);
    expect(screen.getByRole('heading', { level: 1, name: 'All silver' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Remove filter: Up to ₹1,000' })).toBeInTheDocument();
  });

  test('keeps who the gift is for in the filter form', async () => {
    const { container } = await open({ for: 'mother' });
    expect(container.querySelector('input[type="hidden"][name="for"]')).toHaveValue('mother');
  });
});
