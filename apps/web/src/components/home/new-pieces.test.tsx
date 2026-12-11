import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { catalogProduct } from '../../../test/shop-fixtures';
import { CartProvider } from '../cart/cart-context';
import { ToastProvider } from '../shop/toast';
import { NewPieces } from './new-pieces';

afterEach(cleanup);

const show = (products = [catalogProduct({ id: 'a', name: 'First Chain', slug: 'first-chain' }), catalogProduct({ id: 'b', name: 'Second Chain', slug: 'second-chain' })]) =>
  render(
    <CartProvider>
      <ToastProvider>
        <NewPieces products={products} />
      </ToastProvider>
    </CartProvider>,
  );

test('shows the pieces as product tiles with a Shop all link to the shop', () => {
  show();
  expect(screen.getByRole('heading', { name: 'Find your everyday silver.' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'First Chain' })).toHaveAttribute('href', '/products/first-chain');
  expect(screen.getByRole('button', { name: 'Add Second Chain to your bag' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Shop all' })).toHaveAttribute('href', '/shop');
});

test('is absent when there is nothing to show', () => {
  const { container } = show([]);
  expect(container.querySelector('section')).toBeNull();
});
