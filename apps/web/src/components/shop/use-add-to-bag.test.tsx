import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { option } from '../../../test/shop-fixtures';
import { CartProvider, useCart } from '../cart/cart-context';
import { ToastProvider } from './toast';
import { useAddToBag } from './use-add-to-bag';

const product = { slug: 'moon-pendant', name: 'Moon pendant', imageUrl: '/photos/p/400.webp' };

function Harness({ choice }: { choice: ReturnType<typeof option> }) {
  const add = useAddToBag(product);
  const { items } = useCart();
  return (
    <>
      <button type="button" onClick={() => add(choice)}>
        add
      </button>
      <p aria-label="bag">{items.map((item) => `${item.variantId}x${item.quantity}`).join(',')}</p>
    </>
  );
}

function setup(choice: ReturnType<typeof option>) {
  render(
    <CartProvider>
      <ToastProvider>
        <Harness choice={choice} />
      </ToastProvider>
    </CartProvider>,
  );
  return userEvent.setup();
}

describe('useAddToBag', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  test('success says the piece was added', async () => {
    const user = setup(option({ id: 'size:a', maxQuantity: 5 }));
    await user.click(screen.getByRole('button', { name: 'add' }));
    expect(screen.getByLabelText('bag')).toHaveTextContent('size:ax1');
    expect(screen.getByRole('status')).toHaveTextContent('Moon pendant added to your bag');
  });

  test('a single piece added twice says it is already there and the count stays 1', async () => {
    const user = setup(option({ id: 'piece:a', maxQuantity: 1 }));
    await user.click(screen.getByRole('button', { name: 'add' }));
    await user.click(screen.getByRole('button', { name: 'add' }));
    expect(screen.getByLabelText('bag')).toHaveTextContent('piece:ax1');
    expect(screen.getByRole('status')).toHaveTextContent('Moon pendant is already in your bag');
  });

  test('a size with 3 left stops at 3', async () => {
    const user = setup(option({ id: 'size:a', maxQuantity: 3 }));
    for (let i = 0; i < 4; i += 1) await user.click(screen.getByRole('button', { name: 'add' }));
    expect(screen.getByLabelText('bag')).toHaveTextContent('size:ax3');
    expect(screen.getByRole('status')).toHaveTextContent('All 3 of Moon pendant are already in your bag');
  });
});
