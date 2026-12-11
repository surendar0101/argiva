import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { PriceShelves } from './price-shelves';

afterEach(cleanup);

test('links each shelf to the shop with that top price', () => {
  render(<PriceShelves shelves={[1000, 2000, 5000]} />);
  expect(screen.getByRole('heading', { name: 'Shop by price' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Under ₹1,000' })).toHaveAttribute('href', '/shop?max=1000');
  expect(screen.getByRole('link', { name: 'Under ₹5,000' })).toHaveAttribute('href', '/shop?max=5000');
});

test('keeps the space between "Under" and the amount, which a flex box would drop', () => {
  render(<PriceShelves shelves={[1000]} />);
  const link = screen.getByRole('link', { name: 'Under ₹1,000' });
  // Every direct child of the link's flex box is a flex item; a lone item keeps its inner space.
  const items = (link.firstElementChild as HTMLElement).children;
  expect(items).toHaveLength(1);
  expect(items[0]!.textContent).toBe('Under ₹1,000');
});

test('is absent with no shelves', () => {
  const { container } = render(<PriceShelves shelves={[]} />);
  expect(container).toBeEmptyDOMElement();
});
