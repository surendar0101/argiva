import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { option } from '../../../test/shop-fixtures';
import { CartProvider, useCart } from '../cart/cart-context';
import { QuickAdd } from './quick-add';
import { ToastProvider } from './toast';

function Bag() {
  const { items } = useCart();
  return <p aria-label="bag">{items.map((item) => `${item.variantId}x${item.quantity}`).join(',')}</p>;
}

function setup(options = [option()]) {
  render(
    <CartProvider>
      <ToastProvider>
        <QuickAdd product={{ slug: 'moon-pendant', name: 'Moon pendant', imageUrl: '/photos/p/400.webp', options }} />
        <Bag />
      </ToastProvider>
    </CartProvider>,
  );
  return userEvent.setup();
}

const bag = () => screen.getByLabelText('bag');

describe('QuickAdd', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  test('the + is named for the product and adds the one choice, then says so', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Add Moon pendant to your bag' }));
    expect(bag()).toHaveTextContent('size:onex1');
    expect(screen.getByRole('status')).toHaveTextContent('Moon pendant added to your bag');
  });

  test('a piece already in the bag is not added again, and the message says so', async () => {
    const user = setup([option({ id: 'piece:a', maxQuantity: 1 })]);
    await user.click(screen.getByRole('button', { name: 'Add Moon pendant to your bag' }));
    await user.click(screen.getByRole('button', { name: 'Add Moon pendant to your bag' }));
    expect(bag()).toHaveTextContent('piece:ax1');
    expect(screen.getByRole('status')).toHaveTextContent('Moon pendant is already in your bag');
  });

  test('stops at the number available', async () => {
    const user = setup([option({ maxQuantity: 2 })]);
    const plus = screen.getByRole('button', { name: 'Add Moon pendant to your bag' });
    await user.click(plus);
    await user.click(plus);
    await user.click(plus);
    expect(bag()).toHaveTextContent('size:onex2');
    expect(screen.getByRole('status')).toHaveTextContent('All 2 of Moon pendant are already in your bag');
  });

  test('draws nothing when nothing can be added', () => {
    setup([option({ maxQuantity: 0 })]);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  describe('with sizes', () => {
    const sizes = [
      option({ id: 'size:16', label: '16 in', pricePaise: 129000 }),
      option({ id: 'size:18', label: '18 in', pricePaise: 139000 }),
      option({ id: 'size:20', label: '20 in', pricePaise: 149000, maxQuantity: 0 }),
    ];

    test('the + opens a sheet named by the product, with sold-out sizes disabled and marked', async () => {
      const user = setup(sizes);
      await user.click(screen.getByRole('button', { name: 'Add Moon pendant to your bag' }));
      const sheet = screen.getByRole('dialog', { name: 'Moon pendant' });
      expect(within(sheet).getByRole('button', { name: /16 in/ })).toBeEnabled();
      const soldOut = within(sheet).getByRole('button', { name: /20 in/ });
      expect(soldOut).toBeDisabled();
      expect(soldOut).toHaveTextContent('Sold out');
      expect(bag()).toHaveTextContent('');
    });

    test('shows each size\'s price when prices differ', async () => {
      const user = setup(sizes);
      await user.click(screen.getByRole('button', { name: 'Add Moon pendant to your bag' }));
      const sheet = screen.getByRole('dialog', { name: 'Moon pendant' });
      expect(within(sheet).getByRole('button', { name: /16 in/ })).toHaveTextContent('₹1,290');
      expect(within(sheet).getByRole('button', { name: /18 in/ })).toHaveTextContent('₹1,390');
    });

    test('choosing a size adds it, says so and closes the sheet', async () => {
      const user = setup(sizes);
      await user.click(screen.getByRole('button', { name: 'Add Moon pendant to your bag' }));
      await user.click(screen.getByRole('button', { name: /18 in/ }));
      expect(bag()).toHaveTextContent('size:18x1');
      expect(screen.getByRole('status')).toHaveTextContent('Moon pendant added to your bag');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    test('choosing a size puts focus back on the +', async () => {
      const user = setup(sizes);
      const plus = screen.getByRole('button', { name: 'Add Moon pendant to your bag' });
      await user.click(plus);
      await user.click(screen.getByRole('button', { name: /18 in/ }));
      expect(plus).toHaveFocus();
    });

    test('closing the sheet with Escape puts focus back on the +', async () => {
      const user = setup(sizes);
      const plus = screen.getByRole('button', { name: 'Add Moon pendant to your bag' });
      await user.click(plus);
      screen.getByRole('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(plus).toHaveFocus();
    });

    test('the close button closes it', async () => {
      const user = setup(sizes);
      await user.click(screen.getByRole('button', { name: 'Add Moon pendant to your bag' }));
      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
