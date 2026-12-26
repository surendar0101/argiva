import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OfferListRow, SaveOffersInput } from '../../../server/admin/bulk-offers';
import type { PriceDesk } from '../desk';
import { Offers } from './offers';

vi.mock('../../../app/admin/(signed-in)/prices/actions', () => ({}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

let at = 0;
function row(over: Partial<OfferListRow> = {}): OfferListRow {
  const n = ++at;
  return {
    target: { type: 'product', id: `p${n}` },
    productId: `p${n}`,
    code: `AR-${n}`,
    name: `Item ${n}`,
    label: 'Whole product',
    offer: { percentBasisPoints: 1000, startsOn: null, endsOn: null },
    state: 'running',
    version: 1,
    waiting: false,
    ...over,
  };
}
const listed = (rows: OfferListRow[], newWaiting = 0) => ({ ok: true as const, rows, newWaiting });
const saved = (done: number, mode: 'applied' | 'requested' = 'applied', skipped: unknown[] = []) => ({
  ok: true as const,
  mode,
  done,
  withdrawn: 0,
  skipped,
});
const saver = () => vi.fn<(input: SaveOffersInput) => Promise<unknown>>();
type Save = ReturnType<typeof saver>;
type Read = ReturnType<typeof vi.fn<() => Promise<unknown>>>;

interface Opening {
  role?: string;
  newWaiting?: number;
  save?: Save;
  offers?: Read;
}

async function open(rows: OfferListRow[], { role = 'owner', newWaiting = 0, save = saver(), offers }: Opening = {}) {
  const read = offers ?? vi.fn<() => Promise<unknown>>().mockResolvedValue(listed(rows, newWaiting));
  const desk = { space: 'real', role, person: 'u1', offers: read, saveOffers: save } as unknown as PriceDesk;
  render(<Offers desk={desk} />);
  await act(() => Promise.resolve());
  return { read, save };
}
const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
    await Promise.resolve();
  });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const sheet = () => within(screen.getByRole('dialog'));
const confirm = (name = 'End offer') => click(sheet().getByRole('button', { name }));
const tickAll = async () => {
  for (const box of screen.getAllByRole('checkbox')) await click(box);
};

describe('the Offers part', () => {
  it('splits the offers into Running, Upcoming and Ended, each with its count', async () => {
    await open([
      row({ name: 'Anklet' }),
      row({ name: 'Kada', state: 'upcoming', offer: { percentBasisPoints: 500, startsOn: '2026-12-25', endsOn: null } }),
      row({ name: 'Ring', state: 'ended', offer: { percentBasisPoints: 500, startsOn: null, endsOn: '2026-12-01' } }),
    ]);
    expect(button('Running 1')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Anklet')).toBeInTheDocument();
    expect(screen.queryByText('Kada')).not.toBeInTheDocument();
    await click(button('Upcoming 1'));
    expect(screen.getByText('Kada')).toBeInTheDocument();
    expect(screen.getByText('Starts 25 Dec')).toBeInTheDocument();
    await click(button('Ended 1'));
    expect(screen.getByText('Ended 1 Dec')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /End offer/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByText('Offers that reach their end date stay here for 30 days.')).toBeInTheDocument();
  });

  it("names a size's offer with its size, and its typed price", async () => {
    await open([row({ name: 'Toe ring', label: 'Size 12', target: { type: 'size', id: 's1' }, offer: { priceBeforeGstPaise: 50000, startsOn: null, endsOn: null } })]);
    expect(screen.getByText(/Size 12 · .*500 before GST/)).toBeInTheDocument();
    await click(button('End offer on Toe ring, Size 12'));
    expect(sheet().getByText('End the offer on Toe ring, Size 12 now? Another offer on the product still applies where there is one.')).toBeInTheDocument();
  });

  it('asks before ending several, then ends them as they were', async () => {
    const rows = Array.from({ length: 6 }, () => row({ version: 3 }));
    const save = saver().mockResolvedValue(saved(6));
    const { read } = await open(rows, { save });
    await tickAll();
    await click(button('End 6 offers'));
    expect(sheet().getByText('End the offer on 6 products now? Customers see the full price at once.')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    await confirm();
    expect(save).toHaveBeenCalledWith({
      token: expect.any(String) as string,
      items: rows.map((r) => ({ target: r.target, expectedVersion: 3 })),
      offer: null,
    });
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Ended 6 offers');
  });

  it("sends a Manager's end for approval", async () => {
    const save = saver().mockResolvedValue(saved(1, 'requested'));
    await open([row({ name: 'Anklet' })], { role: 'manager', save });
    await click(button('End offer on Anklet'));
    expect(sheet().getByText('This goes to the Owner as a request.')).toBeInTheDocument();
    await confirm('Send for approval');
    expect(screen.getByRole('status')).toHaveTextContent('Sent 1 for approval');
  });

  it('names what was left out', async () => {
    const save = saver().mockResolvedValue(saved(1, 'applied', [{ target: { type: 'product', id: 'x' }, name: 'Kada', message: 'Changed meanwhile.' }]));
    await open([row(), row()], { save });
    await tickAll();
    await click(button('End 2 offers'));
    await confirm();
    expect(screen.getByText('Kada: Changed meanwhile.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Ended 1 offer. 1 was left out.');
  });

  it('sends more than 200 in two calls, and a retry reuses the token of the one not answered', async () => {
    const rows = Array.from({ length: 201 }, () => row());
    const save = saver().mockResolvedValueOnce(saved(200)).mockRejectedValueOnce(new Error('gone')).mockResolvedValueOnce(saved(1));
    await open(rows, { save });
    await click(screen.getByRole('button', { name: 'Tick all' }));
    await click(button('End 201 offers'));
    await confirm();
    expect(sheet().getByRole('alert')).toHaveTextContent('Ended 200 offers. No answer came for the rest');
    await confirm();
    const calls = save.mock.calls.map(([input]) => input) as [SaveOffersInput, SaveOffersInput, SaveOffersInput];
    expect(calls.map((input) => input.items.length)).toEqual([200, 1, 1]);
    expect(calls[2].token).toBe(calls[1].token);
    expect(calls[1].token).not.toBe(calls[0].token);
    expect(screen.getByRole('status')).toHaveTextContent('Ended 201 offers');
  });

  it('keeps the sheet on a refusal and reads the list again when closed', async () => {
    const save = saver().mockResolvedValue({ ok: false, reason: 'signed_out', message: 'You are signed out.' });
    const { read } = await open([row({ name: 'Anklet' })], { save });
    await click(button('End offer on Anklet'));
    await confirm();
    expect(sheet().getByRole('alert')).toHaveTextContent('Sign in in another tab');
    await click(sheet().getByRole('button', { name: 'Go back' }));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('leaves no list to act on when it cannot be read again', async () => {
    const offers = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce(listed([row({ name: 'Anklet' })]))
      .mockRejectedValueOnce(new Error('gone'))
      .mockResolvedValueOnce(listed([row({ name: 'Kada' })]));
    await open([], { offers, save: saver().mockResolvedValue(saved(1)) });
    await click(button('End offer on Anklet'));
    await confirm();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the offers.');
    expect(screen.queryByRole('button', { name: /End/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Anklet')).not.toBeInTheDocument();
    await click(button('Try again'));
    expect(screen.getByText('Kada')).toBeInTheDocument();
  });

  const upcoming = (over: Partial<OfferListRow> = {}) =>
    row({ state: 'upcoming', offer: { percentBasisPoints: 500, startsOn: '2026-12-25', endsOn: null }, ...over });
  const said = () => sheet().getByText(/^End .* now\? /).textContent;

  it('promises the full price only for a running product offer with no other running on it', async () => {
    await open([
      row({ name: 'Anklet', productId: 'a' }),
      // An upcoming offer on the same product covers nothing yet.
      upcoming({ name: 'Anklet', productId: 'a', label: 'Size 14', target: { type: 'size', id: 's14' } }),
    ]);
    await click(button('End offer on Anklet'));
    expect(said()).toBe('End the offer on Anklet now? Customers see the full price at once.');
  });

  it.each([
    ['a product offer with a size that keeps its own', 'End offer on Anklet'],
    ["a size's offer under a product offer", 'End offer on Anklet, Size 12'],
  ])('says another offer still applies for %s', async (_case, name) => {
    await open([row({ name: 'Anklet', productId: 'a' }), row({ name: 'Anklet', productId: 'a', label: 'Size 12', target: { type: 'size', id: 's12' } })]);
    await click(button(name));
    expect(said()).toMatch(/now\? Another offer on the product still applies where there is one\.$/);
  });

  it('says prices do not change for an offer that has not started', async () => {
    await open([upcoming({ name: 'Kada' })]);
    await click(button('Upcoming 1'));
    await click(button('End offer on Kada'));
    expect(said()).toBe('End the offer on Kada now? It has not started, so prices do not change.');
  });

  it('asks by the number of offers when several share a product', async () => {
    await open([row({ productId: 'a' }), row({ productId: 'a', label: 'Size 12', target: { type: 'size', id: 's12' } })]);
    await tickAll();
    await click(button('End 2 offers'));
    expect(said()).toMatch(/^End 2 offers now\? /);
  });

  it('tells a Manager the price changes once the Owner approves', async () => {
    await open([row({ name: 'Anklet' })], { role: 'manager' });
    await click(button('End offer on Anklet'));
    expect(said()).toBe('End the offer on Anklet now? Customers see the full price once the Owner approves.');
  });

  it('says ending replaces a waiting request, only when one waits', async () => {
    await open([row({ name: 'Anklet', waiting: true }), row({ name: 'Kada' })]);
    const line = 'Ending replaces the change that waits for approval.';
    await click(button('End offer on Kada'));
    expect(sheet().queryByText(line)).not.toBeInTheDocument();
    await click(sheet().getByRole('button', { name: 'Go back' }));
    await tickAll();
    await click(button('End 2 offers'));
    expect(sheet().getByText(line)).toBeInTheDocument();
  });

  it('cannot end anything without a connection', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await open([row({ name: 'Anklet' })]);
    expect(button('End offer on Anklet')).toBeDisabled();
    expect(screen.getByText('Needs a connection.')).toBeInTheDocument();
  });

  it('says how many new offers wait for approval, only when some do', async () => {
    await open([row()]);
    expect(screen.queryByText(/for approval\./)).not.toBeInTheDocument();
    cleanup();
    await open([], { newWaiting: 2 });
    expect(screen.getByText('2 new offers wait for approval.')).toBeInTheDocument();
    cleanup();
    await open([], { newWaiting: 1 });
    expect(screen.getByText('1 new offer waits for approval.')).toBeInTheDocument();
  });
});
