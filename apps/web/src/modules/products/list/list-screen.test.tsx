import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListRow } from '../../../server/admin/product-list';
import { forgetList } from './memory';
import { ListScreen, type ListScreenProps } from './list-screen';
import type { ListView } from './query';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const NOW = '2026-12-24T06:00:00Z'; // 11:30 in India
const row = (over: Partial<ListRow> = {}): ListRow => ({
  id: 'p1',
  code: 'RNG-0001',
  name: 'Plain ring',
  categoryName: 'Rings',
  state: 'published',
  needsPrice: false,
  waitingPaise: null,
  waitingMine: false,
  sentBack: false,
  price: { fromPaise: 124000, toPaise: 124000 },
  offer: null,
  stock: { count: 6, pieces: false, low: false },
  missing: [],
  photo: null,
  changedAt: new Date('2026-12-24T05:12:00Z'),
  changedBy: 'Asha Rao',
  waiting: false,
  ...over,
});

const view = (over: Partial<ListView> = {}): ListView => ({ q: '', chip: 'all', sort: 'changed', categoryIds: [], silver: [], noPhoto: false, ...over });
const COUNTS = { all: 142, draft: 9, needs_price: 4, waiting: 2, low_stock: 5, on_offer: 6, live: 130, archived: 3 };

let loadMore: ReturnType<typeof vi.fn>;
let find: ReturnType<typeof vi.fn>;

const props = (over: Partial<ListScreenProps> = {}): ListScreenProps => ({
  view: view(),
  result: { rows: [row()], next: null, total: 1 },
  counts: Promise.resolve(COUNTS),
  categories: [{ id: 'c1', name: 'Rings' }],
  viewer: { id: 'u1', canEdit: true, canPrice: true },
  now: NOW,
  loadMore: loadMore as ListScreenProps['loadMore'],
  find: find as ListScreenProps['find'],
  count: vi.fn(() => Promise.resolve(COUNTS)),
  ...over,
});
const show = async (over: Partial<ListScreenProps> = {}) => {
  const drawn = render(<ListScreen {...props(over)} />);
  await act(() => Promise.resolve());
  return drawn;
};
const rows = () => screen.getAllByRole('row').slice(1);
const only = () => rows()[0]!;
const search = () => screen.getByRole('searchbox', { name: 'Search name or code' });
const chips = () => within(screen.getByRole('group', { name: 'Show' })).getAllByRole('link').map((link) => link.textContent);
const online = (value: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
  act(() => void window.dispatchEvent(new Event(value ? 'online' : 'offline')));
};

beforeEach(() => {
  vi.resetAllMocks();
  loadMore = vi.fn();
  find = vi.fn(() => Promise.resolve({ ok: true, found: null }));
  forgetList();
  // The sort's cookie belongs to the admin's addresses.
  window.history.pushState(null, '', '/admin/products');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the rows', () => {
  it('is a table with named columns, and the name is the link', async () => {
    await show();
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Photo', 'Product', 'State', 'Price', 'Stock', 'Changed']);
    expect(within(only()).getByRole('link', { name: /Plain ring/ })).toHaveAttribute('href', '/admin/products/p1');
    expect(only()).toHaveTextContent('RNG-0001');
    expect(only()).toHaveTextContent('Rings');
    expect(only()).toHaveTextContent('No photo');
    expect(only()).toHaveTextContent('LIVE');
    expect(only()).toHaveTextContent('₹1,240');
    expect(only()).toHaveTextContent('6 pcs');
    expect(only()).toHaveTextContent('10:42');
    expect(only()).toHaveTextContent('AR');
  });

  it.each([
    ['a draft with nothing missing', { state: 'draft' }, ['DRAFT', 'Ready to publish'], []],
    ['a draft with things missing', { state: 'draft', missing: ['photo', 'care', 'description'] }, ['DRAFT', 'Missing: photo, care'], ['description']],
    ['a live product with a new price waiting', { waiting: true, waitingPaise: 205000 }, ['LIVE', '₹2,050 waiting for the Owner'], []],
    ['a product with no price', { state: 'draft', needsPrice: true, price: null }, ['NEEDS PRICE', 'No price'], ['DRAFT']],
    ['a Manager’s own request', { state: 'draft', needsPrice: true, price: null, waiting: true, waitingPaise: 205000, waitingMine: true }, ['WAITING', '₹2,050 waiting for the Owner'], ['NEEDS PRICE']],
    ['a request sent back', { sentBack: true }, ['PROBLEM', 'Sent back'], ['LIVE']],
    ['several prices', { price: { fromPaise: 45000, toPaise: 62000 } }, ['₹450 to ₹620'], []],
    ['pieces', { stock: { count: 4, pieces: true, low: false } }, ['4 pieces'], ['pcs']],
    ['one piece, low', { stock: { count: 1, pieces: true, low: true } }, ['1 piece', 'low'], ['1 pieces']],
    ['low stock', { stock: { count: 2, pieces: false, low: true } }, ['2 left', '2 low'], []],
    ['an upcoming offer', { offer: { percentBasisPoints: 1000, fromPaise: 111600, toPaise: 111600, startsOn: '2026-12-25', endsOn: null, running: false } }, ['₹1,240', '10% off from 25 Dec'], ['₹1,116']],
    ['a running offer with no end', { offer: { percentBasisPoints: 1000, fromPaise: 111600, toPaise: 111600, startsOn: null, endsOn: null, running: true } }, ['10% off, no end date'], []],
  ] as [string, Partial<ListRow>, string[], string[]][])('says it for %s', async (_, over, has, hasNot) => {
    await show({ result: { rows: [row(over)], next: null, total: 1 } });
    for (const words of has) expect(only()).toHaveTextContent(words);
    for (const words of hasNot) expect(only()).not.toHaveTextContent(words);
  });

  it('shows a running offer as the offer price, the old price struck through and the end', async () => {
    await show({ result: { rows: [row({ offer: { percentBasisPoints: 1000, fromPaise: 111600, toPaise: 111600, startsOn: '2026-12-01', endsOn: '2026-12-31', running: true } })], next: null, total: 1 } });
    expect(only()).toHaveTextContent('₹1,116');
    expect(only().querySelector('s')).toHaveTextContent('₹1,240');
    expect(only()).toHaveTextContent('was');
    expect(only()).toHaveTextContent('10% off till 31 Dec');
  });

  it('says a price is waiting even when its amount could not be read', async () => {
    await show({ result: { rows: [row({ state: 'draft', waiting: true, waitingMine: true })], next: null, total: 1 } });
    expect(only()).toHaveTextContent('WAITING');
    expect(only()).toHaveTextContent('A price is waiting for the Owner');
  });

  it('shows an archived product without a stamp, saying when and by whom', async () => {
    await show({ view: view({ chip: 'archived' }), result: { rows: [row({ state: 'archived', changedAt: new Date('2026-12-12T05:00:00Z') })], next: null, total: 1 } });
    expect(only()).toHaveTextContent('Archived 12 Dec by Asha Rao');
    expect(only()).not.toHaveTextContent('LIVE');
    expect(only()).not.toHaveTextContent('DRAFT');
  });

  it('says Yesterday, then the date, for older changes', async () => {
    await show({
      result: {
        rows: [row({ id: 'a', changedAt: new Date('2026-12-23T05:00:00Z') }), row({ id: 'b', changedAt: new Date('2025-12-03T05:00:00Z') })],
        next: null,
        total: 2,
      },
    });
    expect(rows()[0]).toHaveTextContent('Yesterday');
    expect(rows()[1]).toHaveTextContent('3 Dec 2025');
  });
});

describe('the chips and filters', () => {
  it('shows a count on each chip and hides those with none', async () => {
    await show({ counts: Promise.resolve({ ...COUNTS, waiting: 0, on_offer: 0 }) });
    expect(chips()).toEqual(['All 142', 'Drafts 9', 'Needs price 4', 'Low stock 5', 'Live 130', 'Archived 3']);
  });

  it('keeps All and the chosen chip even at none', async () => {
    await show({ view: view({ chip: 'waiting' }), counts: Promise.resolve({ ...COUNTS, all: 0, waiting: 0 }) });
    expect(chips()).toContain('All 0');
    expect(screen.getByRole('link', { name: 'Waiting 0' })).toHaveAttribute('aria-current', 'true');
  });

  it('shows a dash until the counts arrive, and no numbers if they fail', async () => {
    let give: (value: null) => void = () => {};
    await show({ counts: new Promise((resolve) => (give = resolve)) });
    expect(chips()).toContain('Drafts –');
    await act(() => Promise.resolve(give(null)));
    expect(chips()).toContain('Drafts');
    expect(only()).toHaveTextContent('Plain ring');
  });

  it('gives an Editor no Waiting chip', async () => {
    await show({ viewer: { id: 'u1', canEdit: true, canPrice: false } });
    expect(screen.queryByRole('link', { name: /Waiting/ })).not.toBeInTheDocument();
  });

  it('shows the filters in use, each removable', async () => {
    await show({ view: view({ categoryIds: ['c1'], silver: [{ purity: '92.5', finish: 'plain' }], noPhoto: true, method: 'calculator' }) });
    const active = within(screen.getByRole('group', { name: 'Active filters' }));
    expect(active.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
      'Remove filter Rings',
      'Remove filter 92.5% plain',
      'Remove filter Price worked out from the weight',
      'Remove filter Has no photo',
    ]);
    fireEvent.click(active.getByRole('button', { name: 'Remove filter Rings' }));
    expect(router.replace.mock.calls[0]![0]).not.toContain('category=');
    expect(router.replace.mock.calls[0]![0]).toContain('nophoto=1');
  });

  it('remembers a chosen sort on this device and puts it in the address', async () => {
    await show();
    fireEvent.click(screen.getAllByRole('button', { name: 'Name A–Z', hidden: true })[0]!);
    expect(document.cookie).toContain('argiva_products_sort=name');
    expect(router.replace).toHaveBeenCalledWith('/admin/products?sort=name', { scroll: false });
  });
});

describe('more rows', () => {
  const first = { rows: [row({ id: 'a', name: 'First' }), row({ id: 'b', name: 'Second' })], next: 'n1', total: 142 };
  const more = () => screen.getByRole('button', { name: 'Show 50 more' });

  it('says how many are shown, adds the next rows and drops any already there', async () => {
    loadMore.mockResolvedValue({ ok: true, rows: [row({ id: 'b', name: 'Second' }), row({ id: 'c', name: 'Third' })], next: null, total: 142 });
    await show({ result: first });
    expect(screen.getByText('2 of 142 shown')).toHaveAttribute('role', 'status');
    await act(() => Promise.resolve(void fireEvent.click(more())));
    expect(loadMore).toHaveBeenCalledWith(expect.objectContaining({ chip: 'all', sort: 'changed', after: 'n1' }));
    expect(rows().map((one) => within(one).getByRole('link').textContent)).toEqual(['First', 'Second', 'Third']);
    expect(screen.queryByRole('button', { name: 'Show 50 more' })).not.toBeInTheDocument();
  });

  it('keeps the rows and offers to try again when loading fails', async () => {
    loadMore.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ok: true, rows: [row({ id: 'c' })], next: null, total: 142 });
    await show({ result: first });
    await act(() => Promise.resolve(void fireEvent.click(more())));
    expect(rows()).toHaveLength(2);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load more. Try again');
    await act(() => Promise.resolve(void fireEvent.click(screen.getByRole('button', { name: 'Try again' }))));
    expect(rows()).toHaveLength(3);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('comes back with the same rows, and the one opened marked', async () => {
    loadMore.mockResolvedValue({ ok: true, rows: [row({ id: 'c', name: 'Third' })], next: null, total: 3 });
    const list = await show({ result: { ...first, total: 3 } });
    await act(() => Promise.resolve(void fireEvent.click(more())));
    const link = screen.getByRole('link', { name: /Third/ });
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    list.unmount();
    await show({ result: { ...first, total: 3 } });
    expect(rows()).toHaveLength(3);
    expect(rows()[2]).toHaveAttribute('data-marked');
    expect(rows()[2]).toHaveTextContent('last opened');
  });

  it('starts afresh for another search', async () => {
    loadMore.mockResolvedValue({ ok: true, rows: [row({ id: 'c' })], next: null, total: 3 });
    const list = await show({ result: { ...first, total: 3 } });
    await act(() => Promise.resolve(void fireEvent.click(more())));
    list.rerender(<ListScreen {...props({ view: view({ chip: 'live' }), result: { rows: [row({ id: 'z' })], next: null, total: 1 } })} />);
    await act(() => Promise.resolve());
    expect(rows()).toHaveLength(1);
  });
});

describe('search', () => {
  it('searches 250 ms after typing stops', async () => {
    await show();
    vi.useFakeTimers();
    fireEvent.change(search(), { target: { value: 'ka' } });
    act(() => void vi.advanceTimersByTime(200));
    fireEvent.change(search(), { target: { value: 'kada' } });
    act(() => void vi.advanceTimersByTime(249));
    expect(router.replace).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    expect(router.replace.mock.calls).toEqual([['/admin/products?q=kada', { scroll: false }]]);
  });

  it('opens the product on Enter when the code is exact, with the piece named', async () => {
    find.mockResolvedValue({ ok: true, found: { productId: 'p9', pieceId: 'x3', archived: false } });
    await show();
    fireEvent.change(search(), { target: { value: 'KADA-3' } });
    await act(() => Promise.resolve(void fireEvent.submit(screen.getByRole('search'))));
    expect(find).toHaveBeenCalledWith('KADA-3');
    expect(router.push).toHaveBeenCalledWith('/admin/products/p9?piece=x3');
  });

  it('does not open an answer for text that has changed since', async () => {
    let give: (value: unknown) => void = () => {};
    find.mockReturnValue(new Promise((resolve) => (give = resolve)));
    await show();
    fireEvent.change(search(), { target: { value: 'ANK-1' } });
    fireEvent.submit(screen.getByRole('search'));
    fireEvent.change(search(), { target: { value: 'ANK-12' } });
    await act(() => Promise.resolve(give({ ok: true, found: { productId: 'p9', pieceId: null, archived: false } })));
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('nothing to show', () => {
  const none = { rows: [], next: null, total: 0 };

  it('offers to add the first product in a new shop', async () => {
    await show({ result: none, counts: Promise.resolve({ ...COUNTS, all: 0, archived: 0 }) });
    expect(screen.getByText('No products yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add product' })).toHaveAttribute('href', '/admin/products/new');
  });

  it('offers Add it for a code nobody has', async () => {
    await show({ view: view({ q: 'ank-9999' }), result: none, counts: Promise.resolve({ ...COUNTS, all: 0, archived: 0 }) });
    expect(screen.getByText('No product with code ANK-9999.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add it' })).toHaveAttribute('href', '/admin/products/new?code=ANK-9999');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(router.replace).toHaveBeenCalledWith('/admin/products', { scroll: false });
  });

  it('says nothing matches a name, without Add it', async () => {
    await show({ view: view({ q: 'zebra' }), result: none, counts: Promise.resolve({ ...COUNTS, all: 0, archived: 0 }) });
    expect(screen.getByText('Nothing matches “zebra”.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add it' })).not.toBeInTheDocument();
  });

  it('says when only archived products match, and shows them', async () => {
    await show({ view: view({ q: 'ANK-2' }), result: none, counts: Promise.resolve({ ...COUNTS, all: 0, archived: 1 }) });
    expect(screen.getByText(/1 archived product matches\./)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add it' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show it.' })).toHaveAttribute('href', '/admin/products?q=ANK-2&chip=archived');
  });

  it('offers to clear filters that leave nothing', async () => {
    await show({ view: view({ categoryIds: ['c1'] }), result: none });
    expect(screen.getByText('Nothing matches.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.replace).toHaveBeenCalledWith('/admin/products', { scroll: false });
  });

  it('keeps the search and chips when the list could not be loaded', async () => {
    await show({ view: view({ q: 'kada' }), result: null });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load products.');
    expect(search()).toHaveValue('kada');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe('offline and slow', () => {
  it('keeps the list, says so, and searches only what is loaded', async () => {
    await show({ result: { rows: [row({ id: 'a', name: 'Kada' }), row({ id: 'b', name: 'Toe ring', code: 'TOE-1' })], next: 'n', total: 9 } });
    online(false);
    expect(screen.getByText(/^Offline\. Showing the list from 11:30\./)).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.change(search(), { target: { value: 'kad' } });
    act(() => void vi.advanceTimersByTime(300));
    expect(router.replace).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(1);
    expect(screen.getByText(/Search filters only the loaded rows\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show 50 more' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Needs a connection')).toBeInTheDocument();
  });
});
