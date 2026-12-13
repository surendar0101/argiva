import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { catalogProduct, option } from '../../../test/shop-fixtures';
import { CartProvider } from '../cart/cart-context';
import { ToastProvider } from '../shop/toast';
import { GoesWellWith } from './goes-well-with';

const show = (pieces: ReturnType<typeof catalogProduct>[]) =>
  render(
    <CartProvider>
      <ToastProvider>
        <GoesWellWith pieces={pieces} />
      </ToastProvider>
    </CartProvider>,
  );

const piece = (n: number, over = {}) => catalogProduct({ id: `p${n}`, slug: `piece-${n}`, name: `Piece ${n}`, ...over });

afterEach(cleanup);

describe('GoesWellWith', () => {
  test('shows the heading and a tile for each piece', () => {
    show([piece(1), piece(2)]);
    expect(screen.getByRole('heading', { name: 'Goes well with this' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Piece 1' })).toHaveAttribute('href', '/products/piece-1');
    expect(screen.getByRole('link', { name: 'Piece 2' })).toBeInTheDocument();
  });

  test('shows at most four', () => {
    show([1, 2, 3, 4, 5, 6].map((n) => piece(n)));
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  test('is a labelled section', () => {
    show([piece(1)]);
    expect(screen.getByRole('region', { name: 'Goes well with this' })).toBeInTheDocument();
  });

  test('renders nothing at all with no pieces', () => {
    show([]);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  test('a neighbour that cannot be added says Sold out and has no +', () => {
    show([piece(1, { options: [option({ maxQuantity: 0 })] })]);
    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('two across on a phone and four from 80rem', () => {
    const css = readFileSync(join(__dirname, 'goes-well-with.module.css'), 'utf8');
    expect(css).toMatch(/repeat\(2, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/min-width: 80rem[\s\S]*repeat\(4, minmax\(0, 1fr\)\)/);
  });
});
