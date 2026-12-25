import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogProduct } from '../../../lib/catalog';
import { RECENT_KEY } from '../../../lib/recent-searches';
import { InAList } from './in-a-list';
import { PreviewProvider } from './preview-provider';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

const piece = (name: string): CatalogProduct => ({
  id: name,
  name,
  slug: name.toLowerCase(),
  price: null,
  options: [{ id: `size:${name}`, label: 'One size', pricePaise: 59000, maxQuantity: 3 } as CatalogProduct['options'][number]],
  purity: '92.5',
  purityVerified: true,
  finish: 'plain',
  weightCentigrams: null,
  soldAsPair: false,
  photo: null,
  worn: null,
  publishedAt: null,
} as CatalogProduct);

const BAG = JSON.stringify([{ variantId: 'size:mine', quantity: 2 }]);
const SEARCHES = JSON.stringify(['kada']);

beforeEach(() => {
  localStorage.setItem('argiva-cart', BAG);
  localStorage.setItem(RECENT_KEY, SEARCHES);
});
afterEach(cleanup);

describe('in a list', () => {
  it('shows the product first, beside no more than 3 live pieces of its collection', () => {
    render(<InAList product={piece('Mine')} related={['A', 'B', 'C', 'D'].map(piece)} collectionName="Anklets" />, { wrapper: PreviewProvider });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Anklets');
    expect(screen.getAllByRole('listitem').map((one) => one.querySelector('h2')!.textContent)).toEqual(['Mine', 'A', 'B', 'C']);
  });

  it('stands alone with no neighbours', () => {
    render(<InAList product={piece('Mine')} related={[]} collectionName="Anklets" />, { wrapper: PreviewProvider });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('changes neither the bag nor the recent searches, by + or by a link', () => {
    render(
      <PreviewProvider>
        <InAList product={piece('Mine')} related={[]} collectionName="Anklets" />
      </PreviewProvider>,
    );
    const item = screen.getByRole('listitem');
    fireEvent.click(item.querySelector('button')!);
    expect(screen.getByRole('status').textContent).toBe('Preview only. Nothing is added to a bag.');
    fireEvent.click(item.querySelector('a')!);
    expect(screen.getByRole('status').textContent).toBe('Links are off in a preview.');
    expect(localStorage.getItem('argiva-cart')).toBe(BAG);
    expect(localStorage.getItem(RECENT_KEY)).toBe(SEARCHES);
  });
});
