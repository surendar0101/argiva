import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { option, productDetail } from '../../../test/shop-fixtures';
import { ProductSummary } from './product-summary';

afterEach(cleanup);

const small = option({ id: 'size:s', label: '18 inch', pricePaise: 100000, weightCentigrams: 1200, maxQuantity: 3 });
const large = option({ id: 'size:l', label: '24 inch', pricePaise: 150000, weightCentigrams: 2800, maxQuantity: 3 });

function group() {
  return screen.getByRole('group', { name: /summary/i });
}

describe('ProductSummary', () => {
  test('puts name, price, silver and weight together, in that order', () => {
    render(<ProductSummary product={productDetail({ name: 'Moon Chain', options: [small] })} chosen={small} />);
    const text = group().textContent ?? '';
    const at = ['Moon Chain', '₹1,000', '925 sterling silver', '12\u00a0g'].map((part) => text.indexOf(part));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(screen.getByRole('heading', { level: 1, name: 'Moon Chain' })).toBeInTheDocument();
  });

  test('says "From" with no size chosen and the sizes differ in price', () => {
    render(<ProductSummary product={productDetail({ options: [small, large] })} chosen={null} />);
    expect(group()).toHaveTextContent('From ₹1,000');
  });

  test('shows the chosen size price and weight', () => {
    render(<ProductSummary product={productDetail({ options: [small, large] })} chosen={large} />);
    expect(group()).toHaveTextContent('₹1,500');
    expect(group()).not.toHaveTextContent('From');
    expect(group()).toHaveTextContent('28 g');
  });

  test('shows no weight when the sizes differ and none is chosen, or when the product hides weight', () => {
    const { rerender } = render(<ProductSummary product={productDetail({ options: [small, large] })} chosen={null} />);
    expect(group().textContent).not.toMatch(/\d\u00a0g/g);
    const plain = option({ weightCentigrams: null });
    rerender(<ProductSummary product={productDetail({ options: [plain] })} chosen={plain} />);
    expect(group().textContent).not.toMatch(/\d\u00a0g/g);
  });

  test('uses the shared weight when no size is chosen', () => {
    render(<ProductSummary product={productDetail({ weightCentigrams: 900, options: [option({ weightCentigrams: null })] })} chosen={null} />);
    expect(group()).toHaveTextContent('9 g');
  });

  test('strikes the normal price while an offer runs', () => {
    const offer = option({ pricePaise: 90000, wasPaise: 100000 });
    const { container } = render(<ProductSummary product={productDetail({ options: [offer] })} chosen={offer} />);
    expect(container.querySelector('s')).toHaveTextContent('Was ₹1,000');
    expect(group()).toHaveTextContent('₹900');
  });

  test('says Price unavailable when nothing is priced', () => {
    const unpriced = option({ pricePaise: null });
    render(<ProductSummary product={productDetail({ options: [unpriced] })} chosen={unpriced} />);
    expect(screen.getByRole('status')).toHaveTextContent('Price unavailable');
  });

  test('sold out with nothing chosen still shows the known price, not "From"', () => {
    const gone = option({ maxQuantity: 0 });
    render(<ProductSummary product={productDetail({ options: [gone] })} chosen={null} />);
    expect(group()).toHaveTextContent('₹2,500');
    expect(group()).not.toHaveTextContent('From');
    expect(screen.queryByText('Price unavailable')).not.toBeInTheDocument();
  });

  test('falls back to the shared weight when the chosen size has none', () => {
    const bare = option({ weightCentigrams: null });
    render(<ProductSummary product={productDetail({ weightCentigrams: 900, options: [bare] })} chosen={bare} />);
    expect(group()).toHaveTextContent('9 g');
  });
});
