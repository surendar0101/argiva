import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListRow } from '../../../server/admin/product-list';
import type { BulkDesk } from './bulk';
import { forgetList } from './memory';
import { ListScreen, type ListScreenProps } from './list-screen';
import { ProductNavProvider } from '../nav';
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
  space: 'real' as const,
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
    rows: input.productIds.map((id) => ({ productId: id, name: `Name ${id}`, code: id, expectedVersion: 2, fromPaise: 1000, offerFromPaise: 900, replaces: true, current: 'running' as const, ownOffers: 0, refusal: null })),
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
    for (const name of ['Change prices', 'Put on offer']) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true);
    }
    expect(bar().textContent).toContain('Needs a connection');
    await press('More for ticked products');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'End offers' }).disabled).toBe(true);
    await press('Clear ticks');
    expect(box(1).checked).toBe(false);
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
      .mockResolvedValueOnce({ ok: true, mode: 'applied', done: 37, withdrawn: 0, skipped: [{ target: { type: 'product', id: 'p209' }, name: 'Ring 209', message: 'Changed meanwhile.' }] });
    await press('Put on offer');
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(desk.preview.mock.calls.map(([input]) => input.productIds.length)).toEqual([200, 38]);
    await press('Start offer on 238 products');
    expect(screen.getByRole('alert').textContent).toContain('Offer saved on 200 products. No answer came for the rest');
    // What was saved is unticked; the rest stay ticked behind the sheet.
    expect(bar().textContent).toContain('38 ticked');
    await press('Start offer on 238 products');
    const tokens = desk.save.mock.calls.map(([input]) => input.token);
    expect(desk.save.mock.calls.map(([input]) => input.items.length)).toEqual([200, 38, 200, 38]);
    expect(tokens[2]).toBe(tokens[0]);
    expect(tokens[3]).toBe(tokens[1]);
    expect(tokens[1]).not.toBe(tokens[0]);
    expect(screen.getByText('Offer saved on 237 products.')).toBeTruthy();
    expect(screen.getByText('Ring 209: Changed meanwhile.')).toBeTruthy();
    expect(router.refresh).toHaveBeenCalled();
    // The one skipped stays ticked.
    expect(bar().textContent).toContain('1 ticked');
  });

  it('reads the list again when the offer sheet closes after a lost answer', async () => {
    vi.useFakeTimers();
    await show();
    await press('Select');
    fireEvent.click(box(1));
    desk.save.mockRejectedValue(new Error('lost'));
    await press('Put on offer');
    await act(() => vi.advanceTimersByTimeAsync(300));
    await press('Start offer on 1 product');
    expect(screen.getByRole('alert').textContent).toContain('No answer came, so it may or may not have gone through.');
    expect(router.refresh).not.toHaveBeenCalled();
    await press('Cancel');
    expect(router.refresh).toHaveBeenCalled();
  });

  it('asks nothing of the server after a save in Practice', async () => {
    vi.useFakeTimers();
    render(
      <ProductNavProvider value={{ href: (to) => to, go: () => {} }}>
        <ListScreen {...props()} />
      </ProductNavProvider>,
    );
    await settle();
    await press('Select');
    fireEvent.click(box(1));
    await press('Put on offer');
    await act(() => vi.advanceTimersByTimeAsync(300));
    await press(/^Start offer/);
    expect(screen.getByText(/^Practice: Offer saved/)).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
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

  const offers = (states: Record<string, 'running' | 'upcoming' | 'ended' | null>) =>
    desk.preview.mockImplementation(async (input) => {
      const answer = await previewRows(input);
      if (!answer.ok) return answer;
      return { ...answer, rows: answer.rows.map((one) => ({ ...one, current: one.productId in states ? states[one.productId]! : ('running' as const) })) };
    });
  const endOffers = async () => {
    await press('More for ticked products');
    await press('End offers');
  };

  it('ends only running and scheduled offers, and leaves the rest ticked', async () => {
    offers({ p2: 'upcoming', p3: 'ended' });
    await show();
    await press('Select');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tick all shown' }));
    await endOffers();
    const sheet = screen.getByRole('dialog', { name: 'End the offers?' });
    expect(sheet.textContent).toContain('End the offer on 2 products now?');
    expect(sheet.textContent).toContain('1 scheduled offer is cancelled.');
    expect(desk.save).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole('button', { name: 'End offer' }));
    await settle();
    expect(desk.save.mock.calls[0]![0].items).toEqual([
      { target: { type: 'product', id: 'p1' }, expectedVersion: 2 },
      { target: { type: 'product', id: 'p2' }, expectedVersion: 2 },
    ]);
    expect(screen.getByText('Ended 2 offers.')).toBeTruthy();
    expect(bar().textContent).toContain('1 ticked');
    expect(box(3).checked).toBe(true);
  });

  const manager = { viewer: { id: 'u1', role: 'manager' as const, canEdit: true, canPrice: true } };

  it('tells a Manager scheduled offers are cancelled only once the Owner approves', async () => {
    offers({ p2: 'upcoming' });
    await show(manager);
    await press('Select');
    fireEvent.click(box(2));
    await endOffers();
    expect(screen.getByRole('dialog').textContent).toContain('1 scheduled offer will be cancelled once the Owner approves.');
  });

  it('counts what was taken back in a partly sent end', async () => {
    window.sessionStorage.setItem('argiva.admin.picked.ticks.u1', JSON.stringify(ids(238)));
    desk.save
      .mockResolvedValueOnce({ ok: true, mode: 'requested', done: 199, withdrawn: 1, skipped: [] })
      .mockResolvedValueOnce({ ok: false, reason: 'forbidden', message: 'No.' });
    await show(manager);
    await press('Select');
    await endOffers();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Send for approval' }));
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('Sent 199 for approval. Took back 1 waiting. No.');
  });

  it('says when none of the ticked products has an offer to end', async () => {
    offers({ p1: 'ended' });
    await show();
    await press('Select');
    fireEvent.click(box(1));
    await endOffers();
    expect(screen.getByText('None of the ticked products has a running or scheduled offer on the whole product.')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: /End the offer/ })).toBeNull();
    expect(box(1).checked).toBe(true);
  });

  it('ends more than 200 in batches', async () => {
    window.sessionStorage.setItem('argiva.admin.picked.ticks.u1', JSON.stringify(ids(238)));
    await show();
    await press('Select');
    await endOffers();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'End the offers?' })).getByRole('button', { name: 'End offer' }));
    await settle();
    expect(desk.save.mock.calls.map(([input]) => input.items.length)).toEqual([200, 38]);
    expect(desk.save.mock.calls[0]![0].token).not.toBe(desk.save.mock.calls[1]![0].token);
    expect(screen.getByText('Ended 238 offers.')).toBeTruthy();
    expect(bar().textContent).toContain('0 ticked');
  });

  it('keeps the skipped names of a partly sent offer, and counts what was taken back', async () => {
    vi.useFakeTimers();
    window.sessionStorage.setItem('argiva.admin.picked.ticks.u1', JSON.stringify(ids(201)));
    desk.save
      .mockResolvedValueOnce({ ok: true, mode: 'requested', done: 198, withdrawn: 1, skipped: [{ target: { type: 'product', id: 'p9' }, name: 'Ring 9', message: 'Changed meanwhile.' }] })
      .mockResolvedValueOnce({ ok: false, reason: 'forbidden', message: 'No.' });
    await show({ viewer: { id: 'u1', role: 'manager', canEdit: true, canPrice: true } });
    await press('Select');
    await press('Put on offer');
    await act(() => vi.advanceTimersByTimeAsync(300));
    await press('Send offer for approval');
    const said = 'Offer for 198 products sent for approval. 1 waiting request taken back.';
    expect(screen.getByRole('alert').textContent).toContain(`${said} The rest were not sent. No. Left out: Ring 9: Changed meanwhile.`);
    await press('Cancel');
    expect(screen.getByText(said)).toBeTruthy();
    expect(screen.getByText('Ring 9: Changed meanwhile.')).toBeTruthy();
    // The skipped one and the one never sent.
    expect(bar().textContent).toContain('2 ticked');
    expect(router.refresh).toHaveBeenCalled();
  });

  it('says when a saved offer is only scheduled', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T06:00:00Z'));
    await show();
    await press('Select');
    fireEvent.click(box(1));
    await press('Put on offer');
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2026-12-25' } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    await press('Schedule offer for 25 Dec');
    expect(screen.getByText('Offer scheduled for 25 Dec on 1 product.')).toBeTruthy();
  });

  it('reads every loaded page again after a save', async () => {
    vi.useFakeTimers();
    const fresh = vi.fn<ListScreenProps['loadMore']>((query) =>
      Promise.resolve(query.after ? { ok: true, rows: [{ ...row(51), name: 'Renamed' }], next: null, total: 51 } : { ok: true, rows: some(50), next: 'n', total: 51 }),
    );
    fresh.mockResolvedValueOnce({ ok: true, rows: some(1, 51), next: null, total: 51 });
    await show({ result: { rows: some(50), next: 'n', total: 51 }, loadMore: fresh });
    await press('Show 50 more');
    await press('Select');
    fireEvent.click(box(51));
    await press('Put on offer');
    await act(() => vi.advanceTimersByTimeAsync(300));
    await press('Start offer on 1 product');
    await settle();
    expect(screen.getByRole('link', { name: 'Renamed' })).toBeTruthy();
  });

  describe('Tick all that match', () => {
    const pending = async () => {
      let answer!: (value: Awaited<ReturnType<BulkDesk['matching']>>) => void;
      desk.matching.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const drawn = await show({ result: { rows: some(50), next: 'n', total: 60 } });
      await press('Select');
      fireEvent.click(screen.getByRole('checkbox', { name: 'Tick all shown' }));
      await press('Tick all 60 that match');
      return { drawn, answer: () => act(() => Promise.resolve(answer({ ok: true, ids: ids(60), total: 60 }))) };
    };

    it('holds the bar while it is pending', async () => {
      const { answer } = await pending();
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Change prices' }).disabled).toBe(true);
      await answer();
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Change prices' }).disabled).toBe(false);
      expect(bar().textContent).toContain('60 ticked');
    });

    it('drops an answer after the ticks changed', async () => {
      const { answer } = await pending();
      fireEvent.click(box(1));
      await answer();
      expect(bar().textContent).toContain('49 ticked');
    });

    it('drops an answer after the filter changed', async () => {
      const { drawn, answer } = await pending();
      drawn.rerender(<ListScreen {...props({ view: view({ q: 'one' }), result: { rows: some(1), next: null, total: 1 } })} />);
      await answer();
      expect(bar().textContent).toContain('50 ticked');
    });
  });

  it('counts the ticks off screen in the bar while it cannot tell why', async () => {
    window.sessionStorage.setItem('argiva.admin.picked.ticks.u1', JSON.stringify(ids(2, 90)));
    desk.matching.mockResolvedValue({ ok: false, reason: 'forbidden', message: 'No.' });
    await show({ result: { rows: some(50), next: 'n', total: 60 } });
    await press('Select');
    expect(bar().textContent).toContain('2 ticked are not in the rows shown');
    online(false);
    expect(bar().textContent).toContain('2 ticked are not in the rows shown');
  });
});
