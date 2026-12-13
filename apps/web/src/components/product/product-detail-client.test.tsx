import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { option, photo, productDetail } from '../../../test/shop-fixtures';
import { CartProvider, useCart } from '../cart/cart-context';
import { ToastProvider } from '../shop/toast';
import { ProductDetailClient } from './product-detail-client';
import type { ProductDetail } from '../../lib/catalog';

const twenty = option({ id: 'size:20', label: '20 inch', pricePaise: 210825, weightCentigrams: 1820, maxQuantity: 20 });
const twentyFour = option({ id: 'size:24', label: '24 inch', pricePaise: 179900, weightCentigrams: 2800, maxQuantity: 8 });

function Bag() {
  const { items } = useCart();
  return <p aria-label="bag">{items.map((item) => `${item.variantId}x${item.quantity}`).join(',')}</p>;
}

function show(product: ProductDetail, whatsappNumber: string | null = null) {
  const view = render(
    <CartProvider>
      <ToastProvider>
        <ProductDetailClient product={product} whatsappNumber={whatsappNumber} />
        <Bag />
      </ToastProvider>
    </CartProvider>,
  );
  return { user: userEvent.setup(), ...view };
}

const sized = (options = [twenty, twentyFour]) => productDetail({ name: 'Classic Chain', slug: 'classic-chain', options });

describe('ProductDetailClient', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  test('a piece with several sizes starts with none chosen and asks for a size', () => {
    show(sized());
    expect(screen.getByRole('radio', { name: /20 inch/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /24 inch/ })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Choose a size' })).toBeEnabled();
    expect(screen.getByRole('group', { name: /summary/i })).toHaveTextContent('From ₹1,799');
    expect(screen.getByText('Choose a size', { selector: 'legend' })).toBeInTheDocument();
  });

  test('choosing a size updates the price and weight', async () => {
    const { user } = show(sized());
    await user.click(screen.getByRole('radio', { name: /20 inch/ }));
    const summary = screen.getByRole('group', { name: /summary/i });
    expect(summary).toHaveTextContent('₹2,108.25');
    expect(summary).toHaveTextContent('18.2 g');
    await user.click(screen.getByRole('radio', { name: /24 inch/ }));
    expect(summary).toHaveTextContent('₹1,799');
    expect(summary).toHaveTextContent('28 g');
    expect(screen.getByRole('button', { name: 'Add to bag' })).toBeEnabled();
  });

  test('"Choose a size" on the bar opens the size sheet, and picking there adds that size', async () => {
    const { user } = show(sized());
    await user.click(screen.getByRole('button', { name: 'Choose a size' }));
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: /24 inch/ }));
    expect(screen.getByLabelText('bag')).toHaveTextContent('size:24x1');
  });

  test('a sold-out size stays listed, disabled and marked Sold out', () => {
    show(sized([{ ...twenty, maxQuantity: 0 }, twentyFour]));
    const soldOut = screen.getByRole('radio', { name: /20 inch/ });
    expect(soldOut).toBeDisabled();
    expect(soldOut).toHaveAccessibleName(/Sold out/);
    expect(soldOut).not.toBeChecked();
  });

  test('one addable size is chosen already and added with one tap', async () => {
    const { user } = show(sized([{ ...twenty, maxQuantity: 0 }, twentyFour]));
    // Two options are listed, but only one can be added.
    expect(screen.getByRole('radio', { name: /24 inch/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Add to bag' }));
    expect(screen.getByLabelText('bag')).toHaveTextContent('size:24x1');
    expect(screen.getByRole('status')).toHaveTextContent('Classic Chain added to your bag');
  });

  test('one option only shows no size choice at all', () => {
    show(sized([option({ id: 'size:one', label: 'One size' })]));
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByText('Choose a size')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to bag' })).toBeEnabled();
  });

  test('pieces are asked about as "Choose a piece"', () => {
    show(sized([option({ id: 'piece:a', label: '18 inch, A1', maxQuantity: 1 }), option({ id: 'piece:b', label: '18 inch, A2', maxQuantity: 1 })]));
    expect(screen.getByText('Choose a piece', { selector: 'legend' })).toBeInTheDocument();
  });

  test('the sheet and the bar also say piece when every option is a piece', async () => {
    const { user } = show(sized([option({ id: 'piece:a', label: '18 inch, A1', maxQuantity: 1 }), option({ id: 'piece:b', label: '18 inch, A2', maxQuantity: 1 })]));
    await user.click(screen.getByRole('button', { name: 'Choose a piece' }));
    expect(within(await screen.findByRole('dialog')).getByText('Choose a piece')).toBeInTheDocument();
  });

  test('"Only one like this" appears for a single piece, never beside sizes', () => {
    const { unmount } = show(sized([option({ id: 'piece:a', label: 'One size, A1', maxQuantity: 1 })]));
    expect(screen.getByText('Only one like this')).toBeInTheDocument();
    unmount();
    show(sized());
    expect(screen.queryByText('Only one like this')).not.toBeInTheDocument();
  });

  test('sold out shows Sold out, no working button, and keeps the WhatsApp link', () => {
    show(sized([{ ...twenty, maxQuantity: 0 }, { ...twentyFour, maxQuantity: 0 }]), '919876543210');
    expect(screen.getByRole('button', { name: 'Sold out' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Ask on WhatsApp' })).toBeInTheDocument();
  });

  test('a price that is missing says so and offers no working button', () => {
    show(sized([{ ...twenty, pricePaise: null }]));
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Price unavailable');
    expect(screen.getByRole('button', { name: 'Price unavailable' })).toBeDisabled();
  });

  test('no WhatsApp number leaves no WhatsApp text', () => {
    const { container } = show(sized());
    expect(container.textContent).not.toMatch(/WhatsApp/);
  });

  test('a piece already in the bag is not added twice, and the message says so', async () => {
    const piece = option({ id: 'piece:a', label: 'One size, A1', maxQuantity: 1 });
    const { user } = show(sized([piece]));
    await user.click(screen.getByRole('button', { name: 'Add to bag' }));
    await user.click(screen.getByRole('button', { name: 'Add to bag' }));
    expect(screen.getByLabelText('bag')).toHaveTextContent('piece:ax1');
    expect(screen.getAllByRole('status').map((node) => node.textContent).join(' ')).toContain('Classic Chain is already in your bag');
  });

  test('adds with the small photo and does not open the bag drawer', async () => {
    const { user } = show({ ...sized([option({ id: 'piece:a', label: 'One size, A1', maxQuantity: 1 })]), photo: photo() });
    await user.click(screen.getByRole('button', { name: 'Add to bag' }));
    const saved: unknown = JSON.parse(localStorage.getItem('argiva-cart')!);
    expect(saved).toMatchObject([{ variantId: 'piece:a', imageUrl: '/photos/p/a/400.webp', maxQuantity: 1 }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a chosen size that sells out clears and never changes to another by itself', async () => {
    const product = sized();
    const { user, rerender } = show(product);
    await user.click(screen.getByRole('radio', { name: /20 inch/ }));
    rerender(
      <CartProvider>
        <ToastProvider>
          <ProductDetailClient product={{ ...product, options: [{ ...twenty, maxQuantity: 0 }, twentyFour] }} whatsappNumber={null} />
          <Bag />
        </ToastProvider>
      </CartProvider>,
    );
    expect(screen.getByRole('radio', { name: /20 inch/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /24 inch/ })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Choose a size' })).toBeEnabled();
    expect(screen.getByLabelText('bag')).toHaveTextContent('');
  });
});

describe('ProductDetailClient taps', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  test('one piece takes one tap on the bar', async () => {
    const piece = option({ id: 'piece:a', label: 'One size, A1', maxQuantity: 1 });
    const { user } = show(sized([piece]));
    expect(screen.getByLabelText('bag')).toHaveTextContent('');
    await user.click(screen.getByRole('button', { name: 'Add to bag' }));
    expect(screen.getByLabelText('bag')).toHaveTextContent('piece:ax1');
  });

  test('sizes take the bar tap plus one size tap, and focus returns to the bar button', async () => {
    const { user } = show(sized());
    await user.click(screen.getByRole('button', { name: 'Choose a size' }));
    const sheet = await screen.findByRole('dialog');
    expect(screen.getByLabelText('bag')).toHaveTextContent('');
    await user.click(within(sheet).getByRole('button', { name: /24 inch/ }));
    expect(screen.getByLabelText('bag')).toHaveTextContent('size:24x1');
    await waitFor(() => expect(within(screen.getByRole('group', { name: 'Purchase' })).getByRole('button')).toHaveFocus());
  });
});
