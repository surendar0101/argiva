import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListRow } from '../../../server/admin/product-list';
import { BackToProducts } from './back-link';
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
  viewer: { id: 'u1', role: 'owner', canEdit: true, canPrice: true },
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
    await show({ viewer: { id: 'u1', role: 'catalog_editor', canEdit: true, canPrice: false } });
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
    serve([...first.rows, row({ id: 'c', name: 'Third' })]);
    const result = { ...first, next: '2', total: 3 };
    const list = await show({ result });
    await act(() => Promise.resolve(void fireEvent.click(more())));
    tap(/Third/);
    list.unmount();
    await show({ result });
    expect(rows()).toHaveLength(3);
    expect(rows()[2]).toHaveAttribute('data-marked');
    expect(rows()[2]).toHaveTextContent('last opened');
  });

  it('reads the loaded pages again when a later product moves into the first page', async () => {
    const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((name) => row({ id: name, name }));
    serve([a!, b!, c!, d!]);
    const list = await show({ result: { rows: [a!, b!], next: '2', total: 4 } });
    await act(() => Promise.resolve(void fireEvent.click(more())));
    expect(names()).toEqual(['A', 'B', 'C', 'D']);
    // C was changed, so it is now first and B has moved to the second page.
    serve([c!, a!, b!, d!]);
    list.rerender(<ListScreen {...props({ result: { rows: [c!, a!], next: '2', total: 4 } })} />);
    await act(() => new Promise((done) => setTimeout(done, 0)));
    expect(names()).toEqual(['C', 'A', 'B', 'D']);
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

/** The server's answers when it has these products and pages of two. */
function serve(products: ListRow[]) {
  loadMore = vi.fn(({ after }: { after?: string }) => {
    const from = Number(after ?? 0);
    const next = from + 2 < products.length ? String(from + 2) : null;
    return Promise.resolve({ ok: true, rows: products.slice(from, from + 2), next, total: products.length });
  });
}
/** A click that does not navigate: jsdom cannot. */
const click = (element: HTMLElement) => {
  element.addEventListener('click', (event) => event.preventDefault());
  fireEvent.click(element);
};
const tap = (name: RegExp) => click(screen.getByRole('link', { name }));
const names = () => rows().map((one) => within(one).getByRole('link').textContent);

describe('coming back', () => {
  const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((name) => row({ id: name, name }));
  const first = { rows: [a!, b!], next: '2', total: 4 };
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

  /** Every row loaded, "C" opened, and the list left. */
  const openThird = async (over: Partial<ListScreenProps> = {}) => {
    serve([a!, b!, c!, d!]);
    const list = await show({ result: first, ...over });
    await act(() => Promise.resolve(void fireEvent.click(screen.getByRole('button', { name: 'Show 50 more' }))));
    tap(/^C/);
    list.unmount();
    loadMore.mockClear();
  };

  it('keeps nothing for a new visit: the server’s rows only, none marked', async () => {
    await openThird();
    window.history.pushState(null, '', '/admin/products');
    await show({ result: { rows: [row({ id: 'N', name: 'New' }), a!], next: '2', total: 5 } });
    expect(names()).toEqual(['New', 'A']);
    expect(document.querySelector('tr[data-marked]')).toBeNull();
    expect(loadMore).not.toHaveBeenCalled();
  });

  it('forgets after one use', async () => {
    await openThird();
    const back = await show({ result: first });
    await settle();
    back.unmount();
    await show({ result: first });
    expect(names()).toEqual(['A', 'B']);
  });

  it('re-reads the later pages, and drops rows the server no longer returns', async () => {
    await openThird();
    serve([a!, b!, row({ id: 'C', name: 'C renamed' })]);
    await show({ result: { rows: [a!, b!], next: '2', total: 3 } });
    await settle();
    expect(names()).toEqual(['A', 'B', 'C renamed']);
    expect(rows()[2]).toHaveAttribute('data-marked');
  });

  it('does not bring back the only row once the server has none', async () => {
    const only = { rows: [a!], next: null, total: 1 };
    const list = await show({ result: only });
    tap(/^A$/);
    list.unmount();
    serve([]);
    await show({ result: { rows: [], next: null, total: 0 } });
    await settle();
    expect(screen.queryByRole('link', { name: /^A$/ })).not.toBeInTheDocument();
  });

  it('reads the first page again, in case the screen came back from the browser’s memory', async () => {
    await openThird();
    serve([b!, c!, d!]);
    await show({ result: first });
    await settle();
    expect(names()).toEqual(['B', 'C', 'D']);
  });

  it('keeps nothing for the same person in another role', async () => {
    await openThird();
    await show({ result: first, viewer: { id: 'u1', role: 'catalog_editor', canEdit: true, canPrice: false } });
    expect(names()).toEqual(['A', 'B']);
  });
});

describe('a change made while another is loading', () => {
  const type = (text: string) => fireEvent.change(search(), { target: { value: text } });
  const wait = () => act(() => void vi.advanceTimersByTime(300));
  const asked = () => router.replace.mock.calls.at(-1)![0] as string;
  const chip = () => screen.getByRole('link', { name: /^Drafts/ });
  const sortByName = () => fireEvent.click(screen.getAllByRole('button', { name: 'Name A–Z', hidden: true })[0]!);
  const start = async (over: Partial<ListScreenProps> = {}) => {
    const drawn = await show(over);
    vi.useFakeTimers();
    return drawn;
  };

  it('keeps the chip when typing follows it', async () => {
    await start();
    click(chip());
    type('kada');
    wait();
    expect(asked()).toBe('/admin/products?q=kada&chip=draft');
  });

  it('keeps the typed text when a chip follows it', async () => {
    await start();
    type('kada');
    expect(chip()).toHaveAttribute('href', '/admin/products?q=kada&chip=draft');
    click(chip());
    wait();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('keeps the sort when typing follows it', async () => {
    await start();
    sortByName();
    type('kada');
    wait();
    expect(asked()).toBe('/admin/products?q=kada&sort=name');
  });

  it('keeps the typed text when a sort follows it', async () => {
    await start();
    type('kada');
    sortByName();
    wait();
    expect(router.replace.mock.calls).toEqual([['/admin/products?q=kada&sort=name', { scroll: false }]]);
  });

  it('keeps the filter change when typing follows it, and the text when a filter follows that', async () => {
    await start({ view: view({ categoryIds: ['c1'], noPhoto: true }) });
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Rings' }));
    type('kada');
    wait();
    expect(asked()).toBe('/admin/products?q=kada&nophoto=1');
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Has no photo' }));
    expect(asked()).toBe('/admin/products?q=kada');
  });

  it('keeps the sort when a chip follows it, and the chip when a sort follows that', async () => {
    await start();
    sortByName();
    expect(chip()).toHaveAttribute('href', '/admin/products?chip=draft&sort=name');
    click(chip());
    fireEvent.click(screen.getAllByRole('button', { name: 'Price low to high', hidden: true })[0]!);
    expect(asked()).toBe('/admin/products?chip=draft&sort=price');
  });

  it('does not take the text back when an older answer arrives', async () => {
    const list = await start();
    click(chip());
    type('kada');
    wait();
    type('kadas');
    // The chip's answer, after the person has asked for more.
    list.rerender(<ListScreen {...props({ view: view({ chip: 'draft' }) })} />);
    expect(search()).toHaveValue('kadas');
    wait();
    expect(asked()).toBe('/admin/products?q=kadas&chip=draft');
  });

  it('follows an address changed from outside the screen', async () => {
    const list = await start();
    list.rerender(<ListScreen {...props({ view: view({ q: 'toe', chip: 'live' }) })} />);
    expect(search()).toHaveValue('toe');
    type('toes');
    wait();
    expect(asked()).toBe('/admin/products?q=toes&chip=live');
  });
});

describe('Enter', () => {
  let give: (value: unknown) => void;
  const found = { ok: true, found: { productId: 'p9', pieceId: null, archived: false } };
  const start = async () => {
    find = vi.fn(() => new Promise((resolve) => (give = resolve)));
    const list = await show();
    fireEvent.change(search(), { target: { value: 'ANK-1' } });
    fireEvent.submit(screen.getByRole('search'));
    return list;
  };
  const answer = () => act(() => Promise.resolve(give(found)));

  it('does not pull the person back once they have tapped something else', async () => {
    await start();
    click(screen.getByRole('link', { name: /^Drafts/ }));
    await answer();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('does not pull the person back after Back, or after leaving the screen', async () => {
    const list = await start();
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    await answer();
    fireEvent.submit(screen.getByRole('search'));
    list.unmount();
    await answer();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('opens once however often it is pressed', async () => {
    await start();
    fireEvent.submit(screen.getByRole('search'));
    await answer();
    fireEvent.submit(screen.getByRole('search'));
    await act(() => Promise.resolve());
    expect(find).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledTimes(1);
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

  it('offers neither Add it nor the archived ones until this search has been counted', async () => {
    const list = await show({ view: view({ q: 'ANK-1' }), result: none, counts: Promise.resolve({ ...COUNTS, all: 0, archived: 2 }) });
    const next = { view: view({ q: 'ANK-12' }), result: none };
    list.rerender(<ListScreen {...props({ ...next, counts: new Promise(() => {}) })} />);
    await act(() => Promise.resolve());
    expect(screen.getByText('Nothing matches “ANK-12”.', { ignore: '[data-said]' })).toBeInTheDocument();
    expect(screen.queryByText(/archived/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add it' })).not.toBeInTheDocument();
  });

  it('offers neither when the counting failed', async () => {
    await show({ view: view({ q: 'ANK-12' }), result: none, counts: Promise.resolve(null) });
    expect(screen.queryByRole('link', { name: 'Add it' })).not.toBeInTheDocument();
  });

  it('keeps the search and chips when the list could not be loaded', async () => {
    await show({ view: view({ q: 'kada' }), result: null });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load products.');
    expect(search()).toHaveValue('kada');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe('the filter sheet', () => {
  const open = () => act(() => Promise.resolve(void fireEvent.click(screen.getAllByRole('button', { name: /^(More ▾|Filters)/ })[0]!)));
  const sheet = () => within(screen.getByRole('dialog', { name: 'Filters' }));
  const tick = (name: string) => act(() => Promise.resolve(void fireEvent.click(sheet().getByRole('checkbox', { name }))));

  it('says how many the choice would show', async () => {
    const count = vi.fn(() => Promise.resolve({ ...COUNTS, all: 37 }));
    await show({ count });
    await open();
    await tick('Rings');
    expect(count).toHaveBeenLastCalledWith(expect.objectContaining({ categoryIds: ['c1'] }));
    expect(sheet().getByRole('button', { name: 'Show 37' })).toBeInTheDocument();
  });

  it('applies what was ticked', async () => {
    await show();
    await open();
    await tick('Rings');
    await tick('Has no photo');
    fireEvent.click(sheet().getByRole('button', { name: 'Show 142' }));
    expect(router.replace.mock.calls).toEqual([['/admin/products?category=c1&nophoto=1', { scroll: false }]]);
  });

  it('clears every filter, then applies none', async () => {
    await show({ view: view({ categoryIds: ['c1'], noPhoto: true, method: 'calculator' }) });
    await open();
    await act(() => Promise.resolve(void fireEvent.click(sheet().getByRole('button', { name: 'Clear' }))));
    expect(sheet().getByRole('checkbox', { name: 'Rings' })).not.toBeChecked();
    expect(sheet().getByRole('checkbox', { name: 'Has no photo' })).not.toBeChecked();
    expect(sheet().getByRole('radio', { name: 'Both' })).toBeChecked();
    fireEvent.click(sheet().getByRole('button', { name: /^Show / }));
    expect(router.replace.mock.calls).toEqual([['/admin/products', { scroll: false }]]);
  });

  it('has one group of price choices', async () => {
    await show();
    await open();
    const radios = sheet().getAllByRole<HTMLInputElement>('radio');
    expect(radios[0]!.name).not.toBe('');
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);
  });
});

describe('what is said and where focus goes', () => {
  const spoken = () => document.querySelector('[data-said]')!;

  it('announces the results of a new search, and when nothing matches', async () => {
    const list = await show();
    expect(spoken()).toHaveAttribute('role', 'status');
    expect(spoken()).toHaveTextContent(/^$/);
    list.rerender(<ListScreen {...props({ view: view({ q: 'kada' }), result: { rows: [row()], next: null, total: 1 } })} />);
    await act(() => Promise.resolve());
    expect(spoken()).toHaveTextContent('1 product matches “kada”.');
    list.rerender(<ListScreen {...props({ view: view({ q: 'kadaz' }), result: { rows: [], next: null, total: 0 } })} />);
    await act(() => Promise.resolve());
    expect(spoken()).toHaveTextContent('Nothing matches “kadaz”.');
    list.rerender(<ListScreen {...props({ view: view({ chip: 'live' }), result: { rows: [row()], next: null, total: 5 } })} />);
    await act(() => Promise.resolve());
    expect(spoken()).toHaveTextContent('5 products');
  });

  it('moves to the first new row when "Show 50 more" goes away', async () => {
    loadMore.mockResolvedValue({ ok: true, rows: [row({ id: 'c', name: 'Third' }), row({ id: 'd', name: 'Fourth' })], next: null, total: 3 });
    await show({ result: { rows: [row({ id: 'a', name: 'First' })], next: 'n', total: 3 } });
    const button = screen.getByRole('button', { name: 'Show 50 more' });
    button.focus();
    await act(() => Promise.resolve(void fireEvent.click(button)));
    expect(screen.getByRole('link', { name: 'Third' })).toHaveFocus();
  });

  it.each([
    ['the next chip', 'Remove filter Rings', 'Remove filter Has no photo'],
    ['the search field', 'Remove filter Has no photo', null],
  ])('moves to %s when a filter chip is removed', async (_, removed, then) => {
    await show({ view: view({ categoryIds: ['c1'], noPhoto: true }) });
    const chip = screen.getByRole('button', { name: removed });
    chip.focus();
    fireEvent.click(chip);
    expect(then ? screen.getByRole('button', { name: then }) : search()).toHaveFocus();
  });
});

describe('a tap on the row', () => {
  const opened = () => {
    const seen = vi.fn((event: Event) => event.preventDefault());
    screen.getByRole('link', { name: /Plain ring/ }).addEventListener('click', seen);
    return seen;
  };

  it('is a click on its one link', async () => {
    await show();
    const seen = opened();
    fireEvent.click(screen.getByText('RNG-0001'));
    expect(seen).toHaveBeenCalledTimes(1);
    expect(within(only()).getAllByRole('link')).toHaveLength(1);
  });

  it('does nothing while text is being selected', async () => {
    await show();
    const seen = opened();
    vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => 'RNG' } as Selection);
    fireEvent.click(screen.getByText('RNG-0001'));
    expect(seen).not.toHaveBeenCalled();
  });

  it('opens a new tab with the Command or Control key', async () => {
    await show();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    fireEvent.click(screen.getByText('RNG-0001'), { ctrlKey: true });
    expect(open).toHaveBeenCalledWith(expect.stringContaining('/admin/products/p1'), '_blank', 'noopener');
  });
});

describe('a failed or narrowed list', () => {
  it('does not blame a new search for the old one’s failed "Show 50 more"', async () => {
    let fail: (reason: Error) => void = () => {};
    loadMore = vi.fn(() => new Promise((_, reject) => (fail = reject)));
    const list = await show({ result: { rows: [row()], next: 'n', total: 9 } });
    fireEvent.click(screen.getByRole('button', { name: 'Show 50 more' }));
    list.rerender(<ListScreen {...props({ view: view({ chip: 'live' }), result: { rows: [row({ id: 'z' })], next: 'm', total: 9 } })} />);
    await act(() => Promise.resolve(fail(new Error('gone'))));
    expect(screen.queryByText(/Could not load more/)).not.toBeInTheDocument();
  });

  it('counts the rows on screen, not all the loaded ones, when offline narrows them', async () => {
    const some = ['Kada', 'Toe ring', 'Anklet'].map((name) => row({ id: name, name }));
    await show({ result: { rows: some, next: null, total: 3 } });
    online(false);
    fireEvent.change(search(), { target: { value: 'kad' } });
    expect(screen.queryByText('All 3 shown')).not.toBeInTheDocument();
    expect(screen.getByText('1 of 3 shown')).toBeInTheDocument();
  });
});

describe('offline and slow', () => {
  const narrowed = async (over: Partial<ListScreenProps> = {}) => {
    const list = await show({ result: { rows: [row({ name: 'Kada' })], next: null, total: 1 }, ...over });
    online(false);
    fireEvent.change(search(), { target: { value: 'zz' } });
    return list;
  };

  it('says nothing matches, not that the shop is empty', async () => {
    await narrowed();
    expect(screen.getByText('Nothing matches “zz”.', { ignore: '[data-said]' })).toBeInTheDocument();
    expect(screen.queryByText('No products yet.')).not.toBeInTheDocument();
  });

  it('turns off what needs a connection, with the reason', async () => {
    await narrowed({ view: view({ categoryIds: ['c1'] }) });
    expect(screen.getByText(/Sort and filters need a connection\./)).toBeInTheDocument();
    for (const name of [/^Sort: /, /^Sort\. /, /^Filters/, /^More/, 'Clear search', /^Remove filter/]) {
      for (const button of screen.getAllByRole('button', { name })) {
        expect(button).toHaveAttribute('aria-disabled', 'true');
        expect(button).toHaveAccessibleDescription(/need a connection/);
      }
    }
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(router.replace).not.toHaveBeenCalled();
    expect(search()).toHaveValue('zz');
  });

  it('turns off Clear filters too', async () => {
    await show({ view: view({ categoryIds: ['c1'] }), result: { rows: [], next: null, total: 0 } });
    online(false);
    expect(screen.getByRole('button', { name: 'Clear filters' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('searches for what was typed once the connection is back', async () => {
    await narrowed();
    online(true);
    expect(router.replace.mock.calls).toEqual([['/admin/products?q=zz', { scroll: false }]]);
  });

  it('shows a spinner after 400 ms and says it is still loading after 8 s', async () => {
    let done: () => void = () => {};
    router.replace.mockReturnValue(new Promise<void>((resolve) => (done = resolve)));
    const { container } = await show();
    vi.useFakeTimers();
    fireEvent.click(screen.getAllByRole('button', { name: 'Name A–Z', hidden: true })[0]!);
    const spinner = () => container.querySelector('[data-spinner]');
    const still = () => screen.queryByText('Still loading…');
    act(() => void vi.advanceTimersByTime(399));
    expect(spinner()).toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(spinner()).not.toBeNull();
    act(() => void vi.advanceTimersByTime(7599));
    expect(still()).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(1));
    expect(still()).toHaveAttribute('role', 'status');
    await act(() => Promise.resolve(done()));
    expect(spinner()).toBeNull();
    expect(still()).not.toBeInTheDocument();
  });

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

describe('Back, with more to read', () => {
  const all = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => row({ id: name, name }));
  const first = { rows: all.slice(0, 2), next: '2', total: 6 };
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  const more = () => screen.getByRole('button', { name: 'Show 50 more' });
  const press = () => act(() => Promise.resolve(void fireEvent.click(more())));
  const leftWithFour = async () => {
    serve(all);
    const list = await show({ result: first });
    await press();
    tap(/^C$/);
    list.unmount();
    loadMore.mockClear();
  };

  it('holds "Show 50 more" until the pages have been read again', async () => {
    await leftWithFour();
    loadMore = vi.fn(() => new Promise(() => {}));
    await show({ result: first });
    expect(more()).toHaveAttribute('aria-disabled', 'true');
    loadMore.mockClear();
    await press();
    expect(loadMore).not.toHaveBeenCalled();
  });

  it('keeps the rows and goes on from the last of them when reading again fails', async () => {
    await leftWithFour();
    loadMore.mockRejectedValue(new Error('gone'));
    await show({ result: first });
    await settle();
    expect(names()).toEqual(['A', 'B', 'C', 'D']);
    expect(more()).not.toHaveAttribute('aria-disabled');
    loadMore.mockResolvedValue({ ok: true, rows: all.slice(4), next: null, total: 6 });
    await press();
    expect(loadMore).toHaveBeenLastCalledWith(expect.objectContaining({ after: '4' }));
    expect(names()).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
  });

  it('reads the first page again even when nothing was kept', async () => {
    const list = await show({ result: { rows: [row({ name: 'Old name' })], next: null, total: 1 } });
    list.unmount();
    serve([row({ name: 'New name' })]);
    // The same history entry: this is Back.
    await show({ result: { rows: [row({ name: 'Old name' })], next: null, total: 1 } });
    await settle();
    expect(names()).toEqual(['New name']);
  });

  it('moves focus again the next time "Show 50 more" goes away', async () => {
    const two = { rows: all.slice(0, 1), next: 'n', total: 2 };
    loadMore.mockResolvedValue({ ok: true, rows: [all[1]!], next: null, total: 2 });
    const list = await show({ result: two });
    more().focus();
    await press();
    expect(screen.getByRole('link', { name: 'B' })).toHaveFocus();
    loadMore.mockResolvedValue({ ok: true, rows: [all[3]!], next: null, total: 2 });
    list.rerender(<ListScreen {...props({ view: view({ chip: 'live' }), result: { rows: [all[2]!], next: 'm', total: 2 } })} />);
    await act(() => Promise.resolve());
    more().focus();
    await press();
    expect(screen.getByRole('link', { name: 'D' })).toHaveFocus();
  });
});

describe('leaving while a change is loading', () => {
  const link = (href: string) => {
    const a = document.body.appendChild(document.createElement('a'));
    a.href = href;
    return a;
  };
  afterEach(() => document.querySelectorAll('body > a').forEach((a) => a.remove()));
  const current = () => within(screen.getByRole('group', { name: 'Show' })).getByRole('link', { current: true }).textContent;

  it.each([
    ['Products in the menu', () => click(link('/admin/products'))],
    ['Back', () => act(() => void window.dispatchEvent(new PopStateEvent('popstate')))],
  ])('shows the plain list after %s', async (_, leave) => {
    const list = await show();
    click(screen.getByRole('link', { name: /^Drafts/ }));
    leave();
    list.rerender(<ListScreen {...props()} />);
    await act(() => Promise.resolve());
    expect(current()).toBe('All 142');
  });

  it('drops the search still waiting to be asked for when a link is clicked', async () => {
    await show();
    vi.useFakeTimers();
    fireEvent.change(search(), { target: { value: 'kada' } });
    click(link('/admin/prices'));
    act(() => void vi.advanceTimersByTime(300));
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe('the back link on a product', () => {
  const back = () => screen.getByRole('link', { name: 'Back to products' });
  const kept = async () => {
    const list = await show({ view: view({ chip: 'live', sort: 'name' }), result: { rows: [row({ name: 'A' })], next: null, total: 1 } });
    tap(/^A$/);
    list.unmount();
    // The product's own entry, and two of its steps.
    window.history.pushState(null, '', '/admin/products/p1');
  };

  it('is the plain list when nothing is kept, or it was kept for someone else', async () => {
    const drawn = render(<BackToProducts viewer={{ id: 'u1', role: 'owner' }} />);
    expect(back()).toHaveAttribute('href', '/admin/products');
    drawn.unmount();
    await kept();
    render(<BackToProducts viewer={{ id: 'u2', role: 'owner' }} />);
    expect(back()).toHaveAttribute('href', '/admin/products');
  });

  it('leads to the same list, rows and mark', async () => {
    await kept();
    const drawn = render(<BackToProducts viewer={{ id: 'u1', role: 'owner' }} />);
    expect(back()).toHaveAttribute('href', '/admin/products?chip=live&sort=name');
    click(back());
    drawn.unmount();
    window.history.pushState(null, '', '/admin/products?chip=live&sort=name');
    serve([row({ name: 'A' })]);
    await show({ view: view({ chip: 'live', sort: 'name' }), result: { rows: [row({ name: 'A' })], next: null, total: 1 } });
    expect(document.querySelector('tr[data-marked]')).not.toBeNull();
  });

  it('asks for nothing when opened in another tab', async () => {
    await kept();
    const drawn = render(<BackToProducts viewer={{ id: 'u1', role: 'owner' }} />);
    fireEvent.click(back(), { ctrlKey: true });
    drawn.unmount();
    window.history.pushState(null, '', '/admin/products?chip=live&sort=name');
    await show({ view: view({ chip: 'live', sort: 'name' }), result: { rows: [row({ name: 'A' })], next: null, total: 1 } });
    expect(document.querySelector('tr[data-marked]')).toBeNull();
  });
});

describe('filter chips', () => {
  it('can tell two filters of the same name apart', async () => {
    const error = vi.spyOn(console, 'error');
    await show({ view: view({ categoryIds: ['gone-1', 'gone-2'] }) });
    expect(screen.getAllByRole('button', { name: 'Remove filter Category' })).toHaveLength(2);
    expect(error).not.toHaveBeenCalled();
  });
});
