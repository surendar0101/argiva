import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CartProvider, useCart } from '../cart/cart-context';
import { CartDrawer } from '../cart/cart-drawer';
import { ShopHeader } from './shop-header';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }));

// Anklets deliberately not first, to show it is put first.
const categories = [
  { id: 'c1', name: 'Chains & Pendants', slug: 'chains-and-pendants', description: null },
  { id: 'c0', name: 'Anklets — Our Heritage Collection', slug: 'anklets', description: null },
  { id: 'c2', name: 'Earrings', slug: 'earrings', description: null },
];

function Adder() {
  const { addItem } = useCart();
  return (
    <button
      type="button"
      onClick={() =>
        addItem({
          variantId: 'v1',
          productName: 'Silver Chain',
          variantName: '20 in',
          pricePaise: 100000,
          quantity: 1,
          imageUrl: '',
        })
      }
    >
      Put in
    </button>
  );
}

function renderHeader() {
  return render(
    <CartProvider>
      <ShopHeader categories={categories} />
      <Adder />
      <CartDrawer />
    </CartProvider>,
  );
}

describe('ShopHeader', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  test('the bag is a button whose name carries the count', async () => {
    const user = userEvent.setup();
    renderHeader();
    expect(screen.getByRole('button', { name: 'Your bag, 0 items' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Put in' }));
    // The drawer opens only from a click on the bag, not on add (the page does that).
    expect(screen.getByRole('button', { name: 'Your bag, 1 item' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Put in' }));
    expect(screen.getByRole('button', { name: 'Your bag, 2 items' })).toBeInTheDocument();
  });

  test('the bag button opens the drawer and closing it returns focus to the button', async () => {
    const user = userEvent.setup();
    renderHeader();
    const bag = screen.getByRole('button', { name: 'Your bag, 0 items' });
    await user.click(bag);
    expect(screen.getByRole('dialog', { name: 'Your bag' })).toBeInTheDocument();
    // jsdom has no Escape-to-cancel for dialogs, so the cancel event stands in for the key.
    fireEvent(screen.getByRole('dialog', { name: 'Your bag' }), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog', { name: 'Your bag' })).toBeNull();
    expect(bag).toHaveFocus();
  });

  test('the bell swings when something is added, not on first load', async () => {
    localStorage.setItem(
      'argiva-cart',
      JSON.stringify([
        { variantId: 'v0', productName: 'Old', variantName: 'x', pricePaise: 100, quantity: 3, imageUrl: '' },
      ]),
    );
    const user = userEvent.setup();
    renderHeader();
    const bag = await screen.findByRole('button', { name: 'Your bag, 3 items' });
    expect(bag.querySelector('[data-ringing]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Put in' }));
    expect(bag.querySelector('[data-ringing]')).not.toBeNull();
  });

  test('on a phone the menu button opens a dialog with the links and Escape returns focus', async () => {
    const user = userEvent.setup();
    renderHeader();
    const menu = screen.getByRole('button', { name: 'Menu' });
    await user.click(menu);
    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    for (const name of ['Chains & Pendants', 'Earrings', 'Our Story', 'FAQ', 'Contact']) {
      expect(within(dialog).getByRole('link', { name })).toBeInTheDocument();
    }
    expect(within(dialog).getByRole('link', { name: 'Earrings' })).toHaveAttribute('href', '/collections/earrings');
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    expect(menu).toHaveFocus();
  });

  test('every link is a link to a page address and the wordmark goes home', () => {
    renderHeader();
    expect(screen.getByRole('link', { name: 'ARGIVA' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Search' })).toHaveAttribute('href', '/search');
    const nav = screen.getByRole('navigation', { name: 'Shop' });
    expect(within(nav).getByRole('link', { name: 'Earrings' })).toHaveAttribute('href', '/collections/earrings');
    expect(within(nav).getByRole('link', { name: 'All collections' })).toHaveAttribute('href', '/collections');
  });

  test('collections use short names and the lead collection comes first, in the bar and the menu', async () => {
    const user = userEvent.setup();
    renderHeader();
    const nav = screen.getByRole('navigation', { name: 'Shop' });
    const names = within(nav).getAllByRole('link').map((link) => link.textContent);
    expect(names.slice(0, 3)).toEqual(['Anklets', 'Chains & Pendants', 'Earrings']);
    expect(screen.queryByText(/Our Heritage Collection/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Menu' }));
    const menuNames = within(screen.getByRole('navigation', { name: 'Shop menu' }))
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(menuNames.slice(0, 3)).toEqual(['Anklets', 'Chains & Pendants', 'Earrings']);
  });

  test('the bar shows the first six collections however many there are, and the menu lists them all and All silver', async () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({ id: `k${i}`, name: `Collection ${i}`, slug: `collection-${i}`, description: null }));
    const user = userEvent.setup();
    render(
      <CartProvider>
        <ShopHeader categories={eight} />
      </CartProvider>,
    );
    const bar = within(screen.getByRole('navigation', { name: 'Shop' })).getAllByRole('link');
    expect(bar.filter((link) => link.getAttribute('href')?.startsWith('/collections/')).map((link) => link.textContent)).toEqual(
      ['Collection 0', 'Collection 1', 'Collection 2', 'Collection 3', 'Collection 4', 'Collection 5'],
    );
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    const menu = within(screen.getByRole('navigation', { name: 'Shop menu' }));
    expect(menu.getByRole('link', { name: 'Collection 7' })).toBeInTheDocument();
    expect(menu.getByRole('link', { name: 'All silver' })).toHaveAttribute('href', '/shop');
  });

  test('an open menu closes when the window widens to the bar', async () => {
    let listener: (() => void) | undefined;
    const query = {
      matches: false,
      addEventListener: (_: string, fn: () => void) => (listener = fn),
      removeEventListener: () => (listener = undefined),
    };
    window.matchMedia = (() => query) as unknown as typeof window.matchMedia;
    const user = userEvent.setup();
    renderHeader();
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
    query.matches = true;
    act(() => listener?.());
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    // @ts-expect-error removing the stand-in
    delete window.matchMedia;
  });
});
