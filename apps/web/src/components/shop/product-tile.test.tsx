import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { catalogProduct, option, photo } from '../../../test/shop-fixtures';
import { CartProvider } from '../cart/cart-context';
import { ProductTile } from './product-tile';
import { ToastProvider } from './toast';

const show = (product = catalogProduct()) =>
  render(
    <CartProvider>
      <ToastProvider>
        <ProductTile product={product} />
      </ToastProvider>
    </CartProvider>,
  );

afterEach(cleanup);

describe('ProductTile', () => {
  test('one link named by the product, with the + beside it and not inside it', () => {
    show();
    const link = screen.getByRole('link', { name: 'Plain Chain' });
    expect(link).toHaveAttribute('href', '/products/plain-chain');
    const plus = screen.getByRole('button', { name: 'Add Plain Chain to your bag' });
    expect(link).not.toContainElement(plus);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  test('says the silver in words with the weight, and the price, with no badge', () => {
    show(catalogProduct({ weightCentigrams: 1250, options: [option({ weightCentigrams: 1250 })] }));
    expect(screen.getByText('925 sterling silver, 12.5 g')).toBeInTheDocument();
    expect(screen.getByText('₹2,500')).toBeInTheDocument();
  });

  test('a priced product with nothing to buy says Sold out and has no +', () => {
    show(catalogProduct({ options: [option({ maxQuantity: 0 })] }));
    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('an unpriced product says the price is unavailable and has no +', () => {
    show(catalogProduct({ price: null, options: [option({ pricePaise: null })] }));
    expect(screen.getByText('Price unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Sold out')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('lays the worn photo behind a hover, with one picture tag only', () => {
    const { container } = show(catalogProduct({ photo: photo(), worn: photo({ src: '/photos/w/1200.webp', srcSet: '/photos/w/400.webp 400w, /photos/w/1200.webp 1200w' }) }));
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(container.querySelector('[aria-hidden="true"]')?.getAttribute('style')).toContain('/photos/w/');
  });

  test('a tile with no + keeps its name level with the tiles that have one', () => {
    const { container } = show(catalogProduct({ options: [option({ maxQuantity: 0 })] }));
    expect(container.querySelector('article')).toHaveAttribute('data-room');
    cleanup();
    expect(show().container.querySelector('article')).toHaveAttribute('data-room');
  });
});
