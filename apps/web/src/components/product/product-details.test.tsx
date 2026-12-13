import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { option, productDetail } from '../../../test/shop-fixtures';
import { productCopy } from '../../product-copy';
import { ProductDetails } from './product-details';

afterEach(cleanup);

const small = option({ id: 'size:s', label: '18 inch', weightCentigrams: 1200 });
const large = option({ id: 'size:l', label: '24 inch', weightCentigrams: 2800 });

function block(name: string) {
  const summary = screen.getByText(name, { selector: 'summary' });
  return summary.closest('details') as HTMLDetailsElement;
}

describe('ProductDetails', () => {
  test('renders the five blocks as details, only the first open', () => {
    const { container } = render(
      <ProductDetails product={productDetail({ options: [small, large], dimensions: '45 cm long' })} chosen={null} />,
    );
    const all = [...container.querySelectorAll('details')];
    expect(all.map((d) => d.querySelector('summary')?.textContent)).toEqual([
      "What's in it",
      'Size guide',
      'Care',
      'Returns',
      'Packing video',
    ]);
    expect(all.map((d) => d.open)).toEqual([true, false, false, false, false]);
  });

  test("What's in it: composition, weight and description; finish and dimensions are not repeated", () => {
    render(
      <ProductDetails
        product={productDetail({ options: [small], finish: 'rose_gold', dimensions: '45 cm long', description: 'Soft moon motif.' })}
        chosen={small}
      />,
    );
    const inside = within(block("What's in it"));
    expect(inside.getByText('925 sterling silver with rose-gold finish')).toBeInTheDocument();
    expect(inside.queryByText('Finish')).not.toBeInTheDocument();
    expect(inside.queryByText('Dimensions')).not.toBeInTheDocument();
    expect(inside.getByText(/12\sg/)).toBeInTheDocument();
    expect(inside.queryByText('45 cm long')).not.toBeInTheDocument();
    expect(inside.getByRole('heading', { level: 2, name: 'About this piece' })).toBeInTheDocument();
    expect(inside.getByText('Soft moon motif.')).toBeInTheDocument();
  });

  test('80 and 60 say the rest is other metals and never 925', () => {
    for (const purity of ['80', '60'] as const) {
      const { unmount } = render(<ProductDetails product={productDetail({ purity, purityVerified: true })} chosen={null} />);
      const inside = within(block("What's in it"));
      expect(inside.getByText(productCopy.restOfMetals(purity))).toBeInTheDocument();
      expect(block("What's in it").textContent).not.toContain('925');
      unmount();
    }
  });

  test('92.5 does not add the other-metals line', () => {
    render(<ProductDetails product={productDetail()} chosen={null} />);
    expect(block("What's in it").textContent).not.toContain('other metals');
  });

  test("What's in it draws no empty list when there is no weight", () => {
    render(<ProductDetails product={productDetail({ options: [option({ weightCentigrams: null })], weightCentigrams: null })} chosen={null} />);
    expect(block("What's in it").querySelector('dl')).toBeNull();
  });

  test('Size guide has one row per label and never prints a piece weight twice', () => {
    const pieceA = option({ id: 'piece:a', label: '18 inch, 12 g', weightCentigrams: 1200 });
    const pieceB = option({ id: 'piece:b', label: '18 inch, 14 g', weightCentigrams: 1400 });
    const dup = option({ id: 'size:dup', label: '24 inch', weightCentigrams: 2800, maxQuantity: 0 });
    render(<ProductDetails product={productDetail({ options: [pieceA, pieceB, large, dup], dimensions: null })} chosen={null} />);
    const guide = block('Size guide');
    expect(guide.querySelectorAll('dt')).toHaveLength(3);
    expect(guide.querySelectorAll('dd')).toHaveLength(1);
    expect(guide.textContent?.match(/12\s?g/g)).toHaveLength(1);
    expect(guide.textContent?.match(/28\s?g/g)).toHaveLength(1);
  });

  test('empty description shows no About heading', () => {
    render(<ProductDetails product={productDetail({ description: '' })} chosen={null} />);
    expect(screen.queryByRole('heading', { name: 'About this piece' })).not.toBeInTheDocument();
  });

  test('Size guide lists each size with weight; left out with no facts', () => {
    const { rerender } = render(
      <ProductDetails product={productDetail({ options: [small, large], dimensions: '45 cm long' })} chosen={null} />,
    );
    const guide = within(block('Size guide'));
    expect(guide.getByText('18 inch')).toBeInTheDocument();
    expect(guide.getByText('24 inch')).toBeInTheDocument();
    expect(block('Size guide').textContent).toMatch(/12\s?g/);
    expect(block('Size guide').textContent).toContain('45 cm long');
    const bare = option({ id: 'size:x', label: '20 inch', weightCentigrams: null });
    rerender(<ProductDetails product={productDetail({ options: [bare], dimensions: null })} chosen={null} />);
    expect(screen.queryByText('Size guide')).not.toBeInTheDocument();
  });

  test('Care uses the product text when set, else the default lines and tarnish note', () => {
    const { rerender } = render(<ProductDetails product={productDetail({ careInstructions: 'Wipe with a dry cloth.' })} chosen={null} />);
    expect(within(block('Care')).getByText('Wipe with a dry cloth.')).toBeInTheDocument();
    expect(block('Care').textContent).not.toContain(productCopy.tarnishNote);
    rerender(<ProductDetails product={productDetail({ careInstructions: null })} chosen={null} />);
    const care = within(block('Care'));
    for (const line of productCopy.careDefault) expect(care.getByText(line)).toBeInTheDocument();
    expect(care.getByText(productCopy.tarnishNote)).toBeInTheDocument();
  });

  test('Returns uses the product text when set, else brand sentences and a policy link', () => {
    const { rerender } = render(<ProductDetails product={productDetail({ returnEligibility: 'Own returns text.' })} chosen={null} />);
    expect(within(block('Returns')).getByText('Own returns text.')).toBeInTheDocument();
    rerender(<ProductDetails product={productDetail({ returnEligibility: null })} chosen={null} />);
    const returns = within(block('Returns'));
    expect(returns.getByText(productCopy.damaged)).toBeInTheDocument();
    expect(returns.getByText(productCopy.noPreferenceReturns)).toBeInTheDocument();
    expect(returns.getByRole('link', { name: 'Read the full returns policy' })).toHaveAttribute('href', '/policies/returns');
  });

  test('Packing video shows the promise and no delivery date or charge', () => {
    const { container } = render(<ProductDetails product={productDetail()} chosen={null} />);
    expect(within(block('Packing video')).getByText(productCopy.packingVideo)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/free|delivered by|shipping charge/i);
  });
});
