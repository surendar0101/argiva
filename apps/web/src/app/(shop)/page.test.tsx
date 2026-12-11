import { ThemeProvider } from '@argiva/ui';
import { fireEvent, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { catalogProduct, option, photo } from '../../../test/shop-fixtures';
import { CartProvider } from '../../components/cart/cart-context';
import { ToastProvider } from '../../components/shop/toast';
import { getCategories, getShopProducts } from '../../lib/catalog';
import HomePage from './page';

vi.mock('../../lib/catalog', () => ({ getCategories: vi.fn(), getShopProducts: vi.fn() }));
const config = vi.hoisted(() => ({ appEnv: 'local' }));
vi.mock('@argiva/config', () => ({ getConfig: () => config }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  config.appEnv = 'local';
});

const categories = [
  { id: 'c1', name: 'Chains & Pendants', slug: 'chains-and-pendants', description: null },
  { id: 'c2', name: 'Rings', slug: 'rings', description: null },
  { id: 'c3', name: 'Anklets — Our Heritage Collection', slug: 'anklets', description: null },
  { id: 'c4', name: 'Mystery Silver', slug: 'mystery', description: null },
];

async function show(look: 'chandni' | 'warm-craft' = 'chandni') {
  const page = await HomePage();
  return render(
    <ThemeProvider themeId={look}>
      <CartProvider>
        <ToastProvider>{page}</ToastProvider>
      </CartProvider>
    </ThemeProvider>,
  );
}

const products = [
  catalogProduct({ id: 'p1', name: 'Plain Chain', slug: 'plain-chain', price: { paise: 90000, wasPaise: null, from: false }, options: [option({ pricePaise: 90000 })], occasions: ['Birthday'], publishedAt: new Date('2026-11-02') }),
  catalogProduct({ id: 'p2', name: 'Silver Ring', slug: 'silver-ring', categorySlug: 'rings', categoryName: 'Rings', photo: photo({ src: '/photos/r/1200.webp', alt: 'A ring on cloth' }), publishedAt: new Date('2026-11-03') }),
];

describe('HomePage with products', () => {
  beforeEach(() => {
    vi.mocked(getCategories).mockResolvedValue(categories);
    vi.mocked(getShopProducts).mockResolvedValue(products);
  });

  test('opens with the lead collection first, then the rest as they come', async () => {
    await show();
    const group = screen.getByRole('group', { name: 'Collections' });
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['Anklets', 'Chains & Pendants', 'Rings', 'Mystery Silver']);
    expect(screen.getAllByRole('link', { name: 'Shop anklets' })[0]).toHaveAttribute('href', '/collections/anklets');
  });

  test('has the nine parts in order', async () => {
    await show();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([
      'Find your everyday silver.',
      'Some pieces become part of your everyday style.',
      'Shop by price',
      'A little silver. A lot of meaning.',
      'What’s in your silver?',
      'We film your parcel being packed.',
      'A legacy that deserves to shine.',
    ]);
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  test('the gift finder offers the shelves and occasions the shop has, and the shelves link to the shop', async () => {
    await show();
    const spend = screen.getByRole('group', { name: 'How much would you like to spend?' });
    // A Rs 900 chain is under every shelf.
    expect(within(spend).getAllByRole('radio').map((radio) => radio.getAttribute('value'))).toEqual(['1000', '2000', '5000']);
    expect(screen.getByRole('radio', { name: 'Birthday' })).toHaveAttribute('name', 'occasion');
    expect(screen.getByRole('link', { name: 'Under ₹1,000' })).toHaveAttribute('href', '/shop?max=1000');
  });

  test('outside production a collection with a drawn opening shows it marked Sample; the others use their newest photo', async () => {
    const { container } = await show();
    expect(container.querySelector('img[data-on]')).toHaveAttribute('src', expect.stringContaining('anklet'));
    expect(screen.getByText('Sample')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Rings' }));
    // A tapped picture takes the stage once it has loaded.
    fireEvent.load(container.querySelector('img[src*="ring"]')!);
    expect(container.querySelector('img[data-on]')).toHaveAttribute('src', expect.stringContaining('ring'));
  });

  test('in production no sample picture is used: a collection with a photo shows it, one without shows its name', async () => {
    config.appEnv = 'production';
    const { container } = await show();
    expect(screen.queryByText('Sample')).not.toBeInTheDocument();
    expect(container.querySelector('img[data-on]')).toBeNull();
    expect(container.querySelector('[data-empty-name]')).toHaveTextContent('Anklets');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Rings' }));
    fireEvent.load(container.querySelector('img[src="/photos/r/1200.webp"]')!);
    expect(container.querySelector('img[data-on]')).toHaveAttribute('src', '/photos/r/1200.webp');
    expect(container.querySelector('img[alt="Silver anklets worn under a blue cotton saree"]')).toBeNull();
  });

  test('works in a look without a moon', async () => {
    const { container } = await show('warm-craft');
    expect(container.querySelector('[data-moon]')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });
});

describe('HomePage with no products', () => {
  beforeEach(() => {
    vi.mocked(getCategories).mockResolvedValue(categories);
    vi.mocked(getShopProducts).mockResolvedValue([]);
  });

  test('keeps the opening, silver guide, film promise and family; drops new pieces, price shelves and gift finder', async () => {
    await show();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What’s in your silver?' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'We film your parcel being packed.' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'A legacy that deserves to shine.' })).toBeInTheDocument();
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
    for (const name of ['Find your everyday silver.', 'Shop by price', 'A little silver. A lot of meaning.']) {
      expect(screen.queryByRole('heading', { name })).not.toBeInTheDocument();
    }
  });

  test('with no collections at all still offers a way on', async () => {
    vi.mocked(getCategories).mockResolvedValue([]);
    await show();
    expect(screen.getByRole('link', { name: 'Explore collections' })).toHaveAttribute('href', '/collections');
  });
});
