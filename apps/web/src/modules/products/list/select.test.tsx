import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListRow } from '../../../server/admin/product-list';
import type { BulkDesk } from './bulk';
import { forgetList } from './memory';
import { ListScreen, type ListScreenProps } from './list-screen';
import type { ListView } from './query';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const row = (at: number): ListRow => ({
  id: `p${at}`,
  code: `RNG-${at}`,
  name: `Ring ${at}`,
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
});
const some = (count: number, from = 1) => Array.from({ length: count }, (_, at) => row(from + at));
const ids = (count: number, from = 1) => some(count, from).map((one) => one.id);

const view = (over: Partial<ListView> = {}): ListView => ({ q: '', chip: 'all', sort: 'changed', categoryIds: [], silver: [], noPhoto: false, ...over });
const COUNTS = { all: 142 };

type PreviewInput = Parameters<BulkDesk['preview']>[0];
type SaveInput = Parameters<BulkDesk['save']>[0];

const desk = {
  person: 'u1',
  lookId: 'chandni' as const,
  matching: vi.fn<BulkDesk['matching']>(),
  preview: vi.fn<BulkDesk['preview']>(),
  save: vi.fn<BulkDesk['save']>(),
  changePrices: vi.fn<BulkDesk['changePrices']>(),
};

const props = (over: Partial<ListScreenProps> = {}): ListScreenProps => ({
  view: view(),
  result: { rows: some(3), next: null, total: 3 },
  counts: Promise.resolve(COUNTS),
  categories: [],
  viewer: { id: 'u1', role: 'owner', canEdit: true, canPrice: true },
  now: '2026-12-24T06:00:00Z',
  loadMore: vi.fn<ListScreenProps['loadMore']>(() => Promise.resolve({ ok: false })),
  find: vi.fn<ListScreenProps['find']>(() => Promise.resolve({ ok: true, found: null })),
  count: vi.fn(() => Promise.resolve(COUNTS)),
  bulk: desk,
  ...over,
});
const settle = () => act(async () => void (await Promise.resolve()));
const show = async (over: Partial<ListScreenProps> = {}) => {
  const drawn = render(<ListScreen {...props(over)} />);
  await settle();
  return drawn;
};
const press = async (name: string | RegExp, init?: object) => {
  fireEvent.click(screen.getByRole('button', { name }), init);
  await settle();
};
const box = (at: number) => screen.getByRole<HTMLInputElement>('checkbox', { name: `Tick Ring ${at}, RNG-${at}` });
const ticked = () => screen.getAllByRole('checkbox').filter((one) => (one as HTMLInputElement).checked && one.getAttribute('aria-label') !== 'Tick all shown').length;
const bar = () => screen.getByRole('group', { name: 'Ticked products' });
const online = (value: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
  act(() => void window.dispatchEvent(new Event(value ? 'online' : 'offline')));
};
const previewRows = (input: PreviewInput): ReturnType<BulkDesk['preview']> =>
  Promise.resolve({
    ok: true,
    tile: null,
    rows: input.productIds.map((id) => ({ productId: id, name: `Name ${id}`, code: id, expectedVersion: 2, fromPaise: 1000, offerFromPaise: 900, replaces: true, ownOffers: 0, refusal: null })),
  });

beforeEach(() => {
  vi.resetAllMocks();
  desk.changePrices.mockReturnValue(true);
  desk.preview.mockImplementation(previewRows);
  desk.save.mockImplementation((input: SaveInput) => Promise.resolve({ ok: true, mode: 'applied', done: input.items.length, withdrawn: 0, skipped: [] }));
  forgetList();
  window.sessionStorage.clear();
  window.history.pushState(null, '', '/admin/products');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('select mode', () => {
  it('has no Select for an Editor, or without the calls for it', async () => {
    await show({ viewer: { id: 'u1', role: 'catalog_editor', canEdit: true, canPrice: false } });
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
    cleanup();
    await show({ bulk: undefined });
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
  });

  it('ticks a range with Shift-click', async () => {
    await show({ result: { rows: some(5), next: null, total: 5 } });
    await press('Select');
    fireEvent.click(box(2));
    fireEvent.click(box(4), { shiftKey: true });
    expect([1, 2, 3, 4, 5].map((at) => box(at).checked)).toEqual([false, true, true, true, false]);
    expect(bar().textContent).toContain('3 ticked');
  });

  it('ticks and unticks all shown, and leaves the name opening the product', async () => {
    await show();
    await press('Select');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tick all shown' }));
    expect(ticked()).toBe(3);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tick all shown' }));
    expect(ticked()).toBe(0);
    expect(screen.getByRole('link', { name: 'Ring 1' }).getAttribute('href')).toBe('/admin/products/p1');
  });

  it('offers to tick all that match, and says when only the first 200 are', async () => {
    desk.matching.mockResolvedValue({ ok: true, ids: ids(200), total: 342 });
    await show({ result: { rows: some(50), next: 'n', total: 342 } });
    await press('Select');
    await press('Tick all shown');
    expect(screen.getByText(/All 50 shown are ticked\./)).toBeTruthy();
    await press('Tick all 342 that match');
    expect(desk.matching).toHaveBeenCalledOnce();
    expect(screen.getByText('The first 200 are ticked.')).toBeTruthy();
    expect(bar().textContent).toContain('200 ticked');
  });

  it('says when they could not all be ticked', async () => {
    desk.matching.mockResolvedValue({ ok: false, reason: 'forbidden', message: 'No.' });
    await show({ result: { rows: some(50), next: 'n', total: 142 } });
    await press('Select');
    await press('Tick all shown');
    await press('Tick all 142 that match');
    expect(screen.getByText('Could not tick them all. No.')).toBeTruthy();
    expect(bar().textContent).toContain('50 ticked');
  });

  it('keeps ticks over a filter change and says how many are hidden', async () => {
    const drawn = await show();
    await press('Select');
    fireEvent.click(box(1));
    fireEvent.click(box(2));
    fireEvent.click(box(3));
    drawn.rerender(<ListScreen {...props({ view: view({ q: 'one' }), result: { rows: some(1), next: null, total: 1 } })} />);
    await settle();
    expect(bar().textContent).toContain('3 ticked');
    expect(screen.getByText('2 ticked are hidden by the filters')).toBeTruthy();
  });

  it('keeps ticks when the screen is left, until Clear ticks', async () => {
    await show();
    await press('Select');
    fireEvent.click(box(1));
    cleanup();
    await show();
    await press('Select');
    expect(box(1).checked).toBe(true);
    await press('More for ticked products');
    await press('Clear ticks');
    expect(box(1).checked).toBe(false);
    cleanup();
    await show();
    await press('Select');
    expect(box(1).checked).toBe(false);
  });

  it('disables Select and the bar offline, but lets select mode be left', async () => {
    await show();
    await press('Select');
    fireEvent.click(box(1));
    online(false);
    for (const name of ['Change prices', 'Put on offer', 'More for ticked products']) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true);
    }
    expect(bar().textContent).toContain('Needs a connection');
    await press('Done');
    expect(screen.getByRole('button', { name: 'Select' }).getAttribute('aria-disabled')).toBe('true');
    await press('Select');
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('allows no action when the list could not be read again', async () => {
    const drawn = await show();
    await press('Select');
    fireEvent.click(box(1));
    drawn.rerender(<ListScreen {...props({ result: null })} />);
    await settle();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Change prices' }).disabled).toBe(true);
  });
});

describe('the bulk bar', () => {
  it('hands the ticked ids to Change many', async () => {
    await show();
    await press('Select');
    fireEvent.click(box(2));
    await press('Change prices');
    expect(desk.changePrices).toHaveBeenCalledWith(['p2']);
  });

  it('says when the ids could not be handed over', async () => {
    desk.changePrices.mockReturnValue(false);
    await show();
    await press('Select');
    fireEvent.click(box(2));
    await press('Change prices');
    expect(screen.getByText('Could not open Change many with these products.')).toBeTruthy();
  });

  it('puts more than 200 on offer in batches, and a retry reuses each token', async () => {
    vi.useFakeTimers();
    // Ticked earlier, under other filters too: more than one call takes.
    window.sessionStorage.setItem('argiva.admin.picked.ticks.u1', JSON.stringify(ids(238)));
    await show();
    await press('Select');
    desk.save
      .mockResolvedValueOnce({ ok: true, mode: 'applied', done: 200, withdrawn: 0, skipped: [] })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: true, mode: 'applied', done: 200, withdrawn: 0, skipped: [] })
      .mockResolvedValueOnce({ ok: true, mode: 'applied', done: 37, withdrawn: 0, skipped: [{ target: { type: 'product', id: 'p9' }, name: 'Ring 9', message: 'Changed meanwhile.' }] });
    await press('Put on offer');
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(desk.preview.mock.calls.map(([input]) => input.productIds.length)).toEqual([200, 38]);
    await press('Start offer on 238 products');
    expect(screen.getByText('200 of 238 were saved. The rest were not. Try again.')).toBeTruthy();
    await press('Start offer on 238 products');
    const tokens = desk.save.mock.calls.map(([input]) => input.token);
    expect(desk.save.mock.calls.map(([input]) => input.items.length)).toEqual([200, 38, 200, 38]);
    expect(tokens[2]).toBe(tokens[0]);
    expect(tokens[3]).toBe(tokens[1]);
    expect(tokens[1]).not.toBe(tokens[0]);
    expect(screen.getByText('Offer saved on 237 products.')).toBeTruthy();
    expect(screen.getByText('Ring 9: Changed meanwhile.')).toBeTruthy();
    expect(router.refresh).toHaveBeenCalled();
    // The one skipped stays ticked.
    expect(bar().textContent).toContain('1 ticked');
  });

  it('tells a Manager the offer is sent for approval', async () => {
    vi.useFakeTimers();
    desk.save.mockResolvedValue({ ok: true, mode: 'requested', done: 1, withdrawn: 0, skipped: [] });
    await show({ viewer: { id: 'u1', role: 'manager', canEdit: true, canPrice: true } });
    await press('Select');
    fireEvent.click(box(1));
    await press('Put on offer');
    await act(() => vi.advanceTimersByTimeAsync(300));
    await press('Send offer for approval');
    expect(screen.getByText('Offer for 1 product sent for approval.')).toBeTruthy();
  });

  it('ends the offers of the ticked products after a confirm', async () => {
    await show();
    await press('Select');
    fireEvent.click(box(1));
    fireEvent.click(box(2));
    await press('More for ticked products');
    await press('End offers');
    const sheet = screen.getByRole('dialog', { name: 'End the offer on 2 products?' });
    expect(desk.save).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole('button', { name: 'End offers' }));
    await settle();
    expect(desk.save).toHaveBeenCalledWith({ token: expect.any(String) as string, items: [{ productId: 'p1', expectedVersion: 2 }, { productId: 'p2', expectedVersion: 2 }], offer: null });
    expect(screen.getByText('Offer ended on 2 products.')).toBeTruthy();
  });

  it('says when none of the ticked products has an offer', async () => {
    desk.preview.mockImplementation(async (input) => {
      const answer = await previewRows(input);
      return answer.ok ? { ...answer, rows: answer.rows.map((one) => ({ ...one, replaces: false })) } : answer;
    });
    await show();
    await press('Select');
    fireEvent.click(box(1));
    await press('More for ticked products');
    await press('End offers');
    expect(screen.getByText('None of the ticked products has an offer on the whole product.')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: /End the offer/ })).toBeNull();
  });
});
