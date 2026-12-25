import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCart } from '../../../components/cart/cart-context';
import { useAddToBag } from '../../../components/shop/use-add-to-bag';
import { PreviewProvider } from './preview-provider';

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const BAG = JSON.stringify([{ variantId: 'size:mine', productName: 'Mine', variantName: 'One size', pricePaise: 100, quantity: 2, imageUrl: '' }]);

function Shop({ onSearch }: { onSearch: () => void }) {
  const { totalCount } = useCart();
  const add = useAddToBag({ slug: 'a', name: 'Kada', imageUrl: '' });
  return (
    <>
      <header>
        <button type="button" onClick={onSearch}>Search</button>
      </header>
      <p>bag {totalCount}</p>
      <button type="button" onClick={() => add({ id: 'size:1', label: 'One size', pricePaise: 100, wasPaise: null, weightCentigrams: null, maxQuantity: 3 })}>
        Add to bag
      </button>
      <a href="/shop">Shop all</a>
    </>
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('argiva-cart', BAG);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the preview provider', () => {
  const draw = (onSearch = vi.fn()) => {
    render(
      <PreviewProvider>
        <Shop onSearch={onSearch} />
      </PreviewProvider>,
    );
    return onSearch;
  };

  it("neither reads nor changes the person's bag", () => {
    const read = vi.spyOn(Storage.prototype, 'getItem');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    draw();
    fireEvent.click(screen.getByRole('button', { name: 'Add to bag' }));
    expect(screen.getByRole('status').textContent).toBe('Preview only. Nothing is added to a bag.');
    expect(screen.getByText('bag 0')).toBeTruthy();
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  // Before the script has loaded nothing here listens, so nothing may be tappable at all.
  it('leaves everything untouchable in the page as sent, and only until the script has loaded', () => {
    const tree = (
      <PreviewProvider>
        <a href="/shop">Shop all</a>
      </PreviewProvider>
    );
    expect(renderToString(tree)).toMatch(/<div inert="">.*href="\/shop"/s);
    const { container } = render(tree);
    expect(container.querySelector('[inert]')).toBeNull();
  });

  it('turns links and the header controls off', () => {
    const onSearch = draw();
    expect(fireEvent.click(screen.getByRole('link', { name: 'Shop all' }))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(onSearch).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('Links are off in a preview.');
  });
});

describe('inside the band page’s frame', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives what was tapped to the band instead of showing a shop message', () => {
    const post = vi.fn();
    vi.stubGlobal('parent', { postMessage: post });
    render(
      <PreviewProvider>
        <a href="/shop">Shop all</a>
      </PreviewProvider>,
    );
    fireEvent.click(screen.getByRole('link'));
    expect(post).toHaveBeenCalledWith({ type: 'argiva-preview-say', message: 'Links are off in a preview.' }, window.location.origin);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('reads the page again when the band page asks, and only then', () => {
    const above = { postMessage: vi.fn() };
    vi.stubGlobal('parent', above);
    router.refresh.mockClear();
    render(<PreviewProvider>{null}</PreviewProvider>);
    const send = (source: unknown, origin = window.location.origin) =>
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'argiva-preview-refresh' }, origin, source: source as Window }));
    send(window);
    send(above, 'https://elsewhere.test');
    expect(router.refresh).not.toHaveBeenCalled();
    send(above);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});
