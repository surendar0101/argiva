import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { RECENT_KEY, readRecentSearches } from '../../lib/recent-searches';
import type { SearchSuggestions } from '../../lib/search-suggestions';
import { SearchSlot } from '../layout/search-slot';

const push = vi.fn();
const route = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => route.pathname }));

const found: SearchSuggestions = {
  products: [
    { slug: 'ghungroo-anklets', name: 'Ghungroo anklets', price: { paise: 210000, wasPaise: null, from: false }, thumb: '/photos/a/400.webp', sample: true },
    { slug: 'bell-anklets', name: 'Bell anklets', price: null, thumb: null, sample: false },
  ],
  collections: [{ slug: 'anklets', name: 'Anklets' }],
};
const nothing: SearchSuggestions = { products: [], collections: [] };
const ok = (body: SearchSuggestions) => Promise.resolve(Response.json(body));
const fetcher = vi.fn<(url: string, init?: { signal?: AbortSignal }) => Promise<Response>>();

const props = {
  suggested: ['anklets', 'rings', 'jhumkas', 'gifts'],
  collections: [
    { slug: 'anklets', name: 'Anklets' },
    { slug: 'rings', name: 'Rings' },
  ],
  whatsappNumber: null as string | null,
};

async function open(over: Partial<typeof props> = {}) {
  const user = userEvent.setup();
  render(<SearchSlot {...props} {...over} />);
  await user.click(screen.getByRole('link', { name: 'Search' }));
  const dialog = await screen.findByRole('dialog', { name: 'Search' });
  return { user, dialog, box: within(dialog).getByRole('searchbox', { name: 'Search products' }) };
}
const pause = (ms: number) => act(() => new Promise((done) => setTimeout(done, ms)));

beforeEach(() => {
  localStorage.clear();
  route.pathname = '/';
  push.mockReset();
  fetcher.mockReset();
  fetcher.mockImplementation(() => ok(found));
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the search panel', () => {
  test('is a link to the search page until the script takes over', () => {
    render(<SearchSlot {...props} />);
    expect(screen.getByRole('link', { name: 'Search' })).toHaveAttribute('href', '/search');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('opens from the header with the cursor in the box', async () => {
    const { box } = await open();
    expect(box).toHaveFocus();
  });

  test('closes on Escape and on Close, and returns focus to the header', async () => {
    const { user } = await open();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Search' })).toHaveFocus();
    await user.click(screen.getByRole('link', { name: 'Search' }));
    await user.click(await screen.findByRole('button', { name: 'Close search' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('closes when the page changes under it, as with Back', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SearchSlot {...props} />);
    await user.click(screen.getByRole('link', { name: 'Search' }));
    await screen.findByRole('dialog');
    route.pathname = '/shop';
    rerender(<SearchSlot {...props} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    route.pathname = '/';
    rerender(<SearchSlot {...props} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('does not open late when the page changed while its code was loading', async () => {
    const { rerender } = render(<SearchSlot {...props} />);
    fireEvent.click(screen.getByRole('link', { name: 'Search' }));
    route.pathname = '/shop';
    rerender(<SearchSlot {...props} />);
    await pause(100);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('waits 200 ms after typing, then asks once for the whole word', async () => {
    const { user, box } = await open();
    await user.type(box, 'ankle');
    await pause(100);
    expect(fetcher).not.toHaveBeenCalled();
    await pause(200);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]![0]).toBe('/search-suggestions?q=ankle');
  });

  test('drops a late answer to an earlier word', async () => {
    let answerFirst: (response: Response) => void = () => undefined;
    fetcher.mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)));
    fetcher.mockImplementationOnce(() => ok(nothing));
    const { user, box, dialog } = await open();
    await user.type(box, 'an');
    await pause(300);
    await user.type(box, 'zz');
    await pause(300);
    expect(fetcher.mock.calls[0]![1]!.signal!.aborted).toBe(true);
    await act(() => {
      answerFirst(Response.json(found));
      return Promise.resolve();
    });
    expect(within(dialog).queryByText('Ghungroo anklets')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('heading', { name: 'Nothing found for “anzz”.' })).toBeInTheDocument();
  });

  test('shows the products and collections as links, and says how many were found', async () => {
    const { user, box, dialog } = await open();
    await user.type(box, 'ankle');
    const hit = await within(dialog).findByRole('link', { name: /Ghungroo anklets/ });
    expect(hit).toHaveAttribute('href', '/products/ghungroo-anklets');
    expect(hit.closest('li')).not.toBeNull();
    expect(hit).toHaveTextContent('₹2,100');
    expect(hit).toHaveTextContent('Sample');
    expect(within(dialog).getByRole('link', { name: /Bell anklets/ })).toHaveTextContent('Price unavailable');
    expect(within(dialog).getByRole('link', { name: 'Anklets' })).toHaveAttribute('href', '/collections/anklets');
    expect(within(dialog).getByRole('status')).toHaveTextContent('2 pieces and 1 collection found for “ankle”.');
  });

  test('arrows move among the results and Enter chooses one, which is remembered and closes the panel', async () => {
    const { user, box, dialog } = await open();
    await user.type(box, 'ankle');
    const first = await within(dialog).findByRole('link', { name: /Ghungroo anklets/ });
    await user.keyboard('{ArrowDown}');
    expect(first).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(within(dialog).getByRole('link', { name: /Bell anklets/ })).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(box).toHaveFocus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(readRecentSearches()).toEqual(['ankle']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('Enter in the box goes to the search page and remembers the words', async () => {
    const { user, box } = await open();
    await user.type(box, 'toe ring{Enter}');
    expect(push).toHaveBeenCalledWith('/search?q=toe%20ring');
    expect(readRecentSearches()).toEqual(['toe ring']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('typing alone remembers nothing', async () => {
    const { user, box } = await open();
    await user.type(box, 'ankle');
    await pause(300);
    expect(readRecentSearches()).toEqual([]);
  });

  test('before typing shows up to five recent searches, then the suggested words, and Clear forgets', async () => {
    localStorage.setItem(RECENT_KEY, JSON.stringify(['one', 'two', 'three', 'four', 'five', 'six']));
    const { user, dialog, box } = await open();
    const recent = within(dialog).getByRole('list', { name: 'Recent searches' });
    expect(within(recent).getAllByRole('link').map((link) => link.textContent)).toEqual(['one', 'two', 'three', 'four', 'five']);
    const suggested = within(dialog).getByRole('list', { name: 'Try searching for' });
    expect(within(suggested).getByRole('link', { name: 'jhumkas' })).toHaveAttribute('href', '/search?q=jhumkas');
    expect(recent.compareDocumentPosition(suggested) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Clear recent searches' }));
    expect(within(dialog).queryByRole('list', { name: 'Recent searches' })).not.toBeInTheDocument();
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
    expect(box).toHaveFocus();
  });

  test('with nothing found says so, offers the collections, and WhatsApp only when it is on', async () => {
    fetcher.mockImplementation(() => ok(nothing));
    const { user, box, dialog } = await open({ whatsappNumber: '919876543210' });
    await user.type(box, 'zzzz');
    expect(await within(dialog).findByRole('heading', { name: 'Nothing found for “zzzz”.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Rings' })).toHaveAttribute('href', '/collections/rings');
    expect(within(dialog).getByRole('link', { name: 'Ask on WhatsApp' })).toBeInTheDocument();
    cleanup();
    const off = await open();
    await off.user.type(off.box, 'zzzz');
    await within(off.dialog).findByRole('heading', { name: 'Nothing found for “zzzz”.' });
    expect(within(off.dialog).queryByRole('link', { name: 'Ask on WhatsApp' })).not.toBeInTheDocument();
  });

  test.each([
    ['the request fails', () => Promise.reject(new Error('offline'))],
    ['the server answers with a fault', () => Promise.resolve(new Response('{}', { status: 500 }))],
  ])('says search is not working and links to the full page when %s', async (_name, answer) => {
    fetcher.mockImplementation(answer);
    const { user, box, dialog } = await open();
    await user.type(box, 'ankle');
    await waitFor(() => expect(within(dialog).getByText('Search isn’t working right now.', { selector: 'p:not([role])' })).toBeInTheDocument());
    expect(within(dialog).getByRole('link', { name: 'Try the search page' })).toHaveAttribute('href', '/search?q=ankle');
  });

  test('keeps itself within the part of the screen the keyboard leaves', async () => {
    const viewport = Object.assign(new EventTarget(), { height: 500, offsetTop: 0 });
    vi.stubGlobal('visualViewport', viewport);
    const { dialog } = await open();
    expect(dialog.style.getPropertyValue('--panel-height')).toBe('500px');
    viewport.height = 380;
    act(() => void viewport.dispatchEvent(new Event('resize')));
    expect(dialog.style.getPropertyValue('--panel-height')).toBe('380px');
  });
});
