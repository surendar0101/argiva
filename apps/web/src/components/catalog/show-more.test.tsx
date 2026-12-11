import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { ShowMore } from './show-more';

afterEach(cleanup);

const query = { inStock: false, sort: 'new' as const, show: 24, silver: '80' as const };

describe('ShowMore', () => {
  test('is a link that asks for the next 24, keeping the filters', () => {
    render(<ShowMore basePath="/shop" query={query} shown={24} more={60} />);
    expect(screen.getByRole('link', { name: 'Show 24 more' })).toHaveAttribute('href', '/shop?silver=80&show=48');
  });
  test('says how many when fewer than 24 are left', () => {
    render(<ShowMore basePath="/shop" query={{ ...query, show: 48 }} shown={48} more={5} />);
    expect(screen.getByRole('link', { name: 'Show 5 more' })).toHaveAttribute('href', '/shop?silver=80&show=72');
  });
  test('goes when there is nothing more', () => {
    const { container } = render(<ShowMore basePath="/shop" query={query} shown={24} more={0} />);
    expect(container).toBeEmptyDOMElement();
  });
  test('at 240 shown, asks the shopper to use the filters instead', () => {
    render(<ShowMore basePath="/shop" query={{ ...query, show: 240 }} shown={240} more={50} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Use the filters to narrow these down.')).toBeInTheDocument();
  });
});
