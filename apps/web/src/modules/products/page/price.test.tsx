import { cleanup, fireEvent, screen } from '@testing-library/react';
import { WITHDRAWN_MESSAGE } from '../../../lib/pricing-answer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProductView } from '../../../server/admin/product-reads';
import { setup, type Given } from './test-page';

vi.mock('next/navigation', () => ({ useRouter: () => router }));
const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const piece = (n: number, over: object = {}) => ({
  id: `x${n}`,
  sizeId: 'z12',
  code: `K-1-${n}`,
  weightCentigrams: 1000,
  state: 'waiting_price' as const,
  lineOverrides: [],
  price: null,
  version: 1,
  priceVersion: 1,
  ...over,
});
const pieces: Partial<ProductView> = { pieces: [piece(1), piece(2)] };
const page = (given: Given = {}) => setup({ ...given, over: { ...pieces, ...given.over } });

const box = (name: string) => screen.getByLabelText<HTMLInputElement>(name, { selector: 'input' });
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const sent = (data: FormData) => Object.fromEntries(data.entries());

describe('prices of one-off pieces', () => {
  it('saves every changed price with one button, and fills all new pieces', async () => {
    const run = page();
    await run.settle();
    type('Same price for all new pieces', '1,200');
    press('Fill');
    press('Save price');
    await run.settle();
    expect(run.savePrice.mock.calls.map(([data]) => sent(data))).toEqual([
      { targetType: 'piece', targetId: 'x1', expectedVersion: '1', price: '1,200', priceRequired: 'yes' },
      { targetType: 'piece', targetId: 'x2', expectedVersion: '1', price: '1,200', priceRequired: 'yes' },
    ]);
    expect(screen.getByText('Saved 2 prices.')).toBeInTheDocument();
  });

  it('lets a Manager send them for approval', async () => {
    const run = page({ role: 'manager' });
    await run.settle();
    type('Price of K-1-1', '500');
    press('Send for approval');
    await run.settle();
    expect(screen.getByText('Sent 1 price for approval.')).toBeInTheDocument();
  });

  it('offers the calculator’s price', async () => {
    const run = page({ suggested: { x1: 141600 } });
    await run.settle();
    press('Use ₹1,416');
    expect(box('Price of K-1-1').value).toBe('1416');
  });

  it('sends nothing and keeps what was typed when the sign-in has ended', async () => {
    const run = page();
    run.mayStillSave.mockResolvedValueOnce({ ok: false, reason: 'signed_out', message: 'You are signed out.' });
    await run.settle();
    type('Price of K-1-1', '500');
    press('Save price');
    await run.settle();
    expect(run.savePrice).not.toHaveBeenCalled();
    expect(screen.getByText('You are signed out.')).toBeInTheDocument();
    expect(box('Price of K-1-1').value).toBe('500');
  });

  it('names a price that cannot be read and saves the others', async () => {
    const run = page();
    await run.settle();
    type('Price of K-1-1', '12,5');
    type('Price of K-1-2', '900');
    press('Save price');
    await run.settle();
    expect(run.savePrice).toHaveBeenCalledTimes(1);
    expect(box('Price of K-1-1').value).toBe('12,5');
    expect(screen.getByText(/^Saved 1 price\. K-1-1: Enter the amount in digits/)).toBeInTheDocument();
  });

  it('is disabled offline and says why', async () => {
    const run = page();
    await run.settle();
    type('Price of K-1-1', '500');
    run.online.set(false);
    await run.settle();
    expect(screen.getByRole('button', { name: 'Save price' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('Needs a connection').length).toBeGreaterThan(0);
  });

  it('counts a typed price and a typed row together when leaving', async () => {
    const run = page();
    await run.settle();
    type('Price of K-1-1', '500');
    type('Price of K-1-2', '600');
    fireEvent.change(screen.getByLabelText('Weights in grams'), { target: { value: '4.2' } });
    fireEvent.click(screen.getByRole('link', { name: 'Back to products' }));
    expect(screen.getByRole('dialog', { name: '3 changes not saved' })).toBeInTheDocument();
  });

  it('asks before leaving, and Save prices saves them', async () => {
    const run = page();
    await run.settle();
    type('Price of K-1-1', '500');
    const link = screen.getByRole('link', { name: 'Back to products' });
    fireEvent.click(link);
    expect(screen.getByRole('dialog', { name: '1 price not saved' })).toBeInTheDocument();
    press('Save prices');
    await run.settle();
    expect(run.savePrice).toHaveBeenCalledTimes(1);
  });
});

describe('Save prices in the leaving sheet, where a waiting request is withdrawn', () => {
  it('stays on the page, so that it is read', async () => {
    const run = page({ role: 'manager' });
    run.savePrice.mockResolvedValueOnce({ status: 'saved', message: WITHDRAWN_MESSAGE });
    await run.settle();
    type('Price of K-1-1', '500');
    const link = screen.getByRole('link', { name: 'Back to products' });
    const followed = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener('click', followed);
    fireEvent.click(link);
    press('Save prices');
    await run.settle();
    expect(followed).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(`K-1-1: ${WITHDRAWN_MESSAGE}`)).toBeInTheDocument();
  });
});

describe('adding pieces', () => {
  it('reads the weights back and adds them with one button', async () => {
    const run = page();
    await run.settle();
    type('Weights in grams', '4.2, 4.5, 3.9');
    expect(screen.getByText('3 pieces: 4.2 g, 4.5 g, 3.9 g')).toBeInTheDocument();
    press('Add 3 pieces');
    await run.settle();
    expect(sent(run.addPieces.mock.calls[0]![0])).toMatchObject({ productId: 'p1', sizeId: 'z12', weights: '4.2, 4.5, 3.9' });
    expect(screen.getByText('Added 2 pieces.')).toBeInTheDocument();
    expect(box('Weights in grams').value).toBe('');
  });

  it('says which weight cannot be read, and takes a number of pieces only for a typed price', async () => {
    const run = page();
    await run.settle();
    type('Weights in grams', '24,6');
    expect(screen.getByTestId('weight-preview')).toHaveTextContent(/"24,6" is not a weight.*with a dot/);
    expect(screen.queryByLabelText('Or how many, without weights')).not.toBeInTheDocument();
    cleanup();
    await page({ over: { method: 'piece_rate', silverCategoryId: null } }).settle();
    expect(screen.getByLabelText('Or how many, without weights')).toBeInTheDocument();
  });
});

describe('a page that is out of date', () => {
  it('is asked for again once when the connection comes back, and no more', async () => {
    const run = page();
    await run.settle();
    fireEvent.change(screen.getByLabelText('Name', { selector: 'input' }), { target: { value: 'Kada 2' } });
    fireEvent.blur(screen.getByLabelText('Name', { selector: 'input' }));
    await run.settle();
    await run.answer({
      status: 'saved',
      version: 5,
      others: [{ field: 'description', by: 'Ravi', at: '2026-12-24T05:00:00Z', mine: false, version: 4 }],
      elsewhere: [],
      unexplained: false,
      wrote: true,
      replaced: {},
    } as never);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    run.online.set(false);
    await run.settle();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    run.online.set(true);
    await run.settle();
    expect(router.refresh).toHaveBeenCalledTimes(2);
    await run.advance(60_000);
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });
});

const at = (before: number) =>
  ({ beforeGstPaise: before, finalPaise: before, handSet: true, input: { gst: { enabled: false } } }) as never;

describe('the current price written another way', () => {
  it('is not sent, and the draft goes', async () => {
    const run = page({ role: 'manager', over: { pieces: [piece(1, { state: 'available', price: at(120000) })] } });
    await run.settle();
    type('Price of K-1-1', '1,200');
    press('Send for approval');
    await run.settle();
    expect(run.savePrice).not.toHaveBeenCalled();
    expect(screen.queryByText(/Sent/)).not.toBeInTheDocument();
    expect(box('Price of K-1-1').value).toBe('1200');
    expect(screen.queryByText('1 price changed')).not.toBeInTheDocument();
  });

  it('goes when the box is left', async () => {
    const run = page({ over: { pieces: [piece(1, { state: 'available', price: at(120000) })] } });
    await run.settle();
    type('Price of K-1-1', '1,200');
    fireEvent.blur(box('Price of K-1-1'));
    expect(box('Price of K-1-1').value).toBe('1200');
    expect(screen.queryByText('1 price changed')).not.toBeInTheDocument();
  });

  it('says what the server says when it withdraws a request', async () => {
    const run = page({ role: 'manager' });
    run.savePrice.mockResolvedValueOnce({ status: 'saved', message: WITHDRAWN_MESSAGE });
    await run.settle();
    type('Price of K-1-1', '500');
    press('Send for approval');
    await run.settle();
    expect(screen.getByText(`K-1-1: ${WITHDRAWN_MESSAGE}`)).toBeInTheDocument();
    expect(screen.queryByText(/Sent \d/)).not.toBeInTheDocument();
  });
});

describe('a Save that only partly got through', () => {
  it('says what was saved, and a retry does not send it again', async () => {
    const run = page();
    run.savePrice.mockResolvedValueOnce({ status: 'saved', message: 'ok' }).mockRejectedValueOnce(new Error('network'));
    await run.settle();
    type('Price of K-1-1', '500');
    type('Price of K-1-2', '600');
    press('Save price');
    await run.settle();
    expect(screen.getByText(/^Saved 1 price\. The shop could not be reached/)).toBeInTheDocument();
    press('Save price');
    await run.settle();
    expect(run.savePrice.mock.calls.map(([data]) => data.get('targetId'))).toEqual(['x1', 'x2', 'x2']);
  });

  it('never says "Sent 0 prices"', async () => {
    const run = page({ role: 'manager' });
    run.savePrice.mockResolvedValueOnce({ status: 'error', message: 'No.' });
    await run.settle();
    type('Price of K-1-1', '500');
    press('Send for approval');
    await run.settle();
    expect(screen.queryByText(/Sent 0/)).not.toBeInTheDocument();
    expect(screen.getByText('K-1-1: No.')).toBeInTheDocument();
  });
});

describe('a size price and its waiting pieces', () => {
  const sized: Partial<ProductView> = {
    tracking: 'piece',
    method: 'piece_rate',
    silverCategoryId: null,
    sizes: [{ id: 'z12', sizeValueId: 'v12', label: '12', quantity: 0, weightCentigrams: null, price: null, version: 1, priceVersion: 1 }],
  };

  it.each([
    ['refused', '700'],
    ['unreadable', '12,5'],
  ])('holds the size’s price back while a piece’s typed price was %s', async (_, typed) => {
    const run = page({ over: sized });
    run.savePrice.mockResolvedValue({ status: 'error', message: 'No.' });
    await run.settle();
    type('Price of new pieces in size 12', '900');
    type('Price of K-1-1', typed);
    press('Save price');
    await run.settle();
    expect(run.savePrice.mock.calls.map(([data]) => data.get('targetType'))).not.toContain('size');
    expect(box('Price of new pieces in size 12').value).toBe('900');
    expect(screen.getByText('Not saved yet. Sort out the price of K-1-1 first, or it would take this one.')).toBeInTheDocument();
  });
});

describe('typing that nothing can save', () => {
  const link = () => screen.getByRole('link', { name: 'Back to products' });
  const leaving = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('lists a price for a piece a colleague sold, with a way to discard it', async () => {
    const run = page();
    await run.settle();
    type('Price of K-1-1', '500');
    run.redraw({ pieces: [piece(1, { state: 'sold' }), piece(2)] });
    await run.settle();
    expect(screen.getByText('Price of K-1-1: 500')).toBeInTheDocument();
    fireEvent.click(link());
    expect(screen.queryByRole('button', { name: /^Save (prices|changes)/ })).not.toBeInTheDocument();
    press('Stay');
    press('Discard Price of K-1-1');
    expect(leaving()).toBe(false);
  });

  it('lists what was typed before the product was archived', async () => {
    const run = page();
    await run.settle();
    type('Weights in grams', '4.2');
    run.redraw({ state: 'archived' });
    await run.settle();
    expect(screen.getByText('New pieces: 4.2')).toBeInTheDocument();
    press('Discard New pieces');
    expect(leaving()).toBe(false);
  });

  it('forgets a piece weight typed back', async () => {
    const run = page();
    await run.settle();
    type('Weight of K-1-1 (grams)', '11');
    expect(leaving()).toBe(true);
    type('Weight of K-1-1 (grams)', '10');
    expect(leaving()).toBe(false);
  });

  it('saves a typed piece weight from the leaving sheet', async () => {
    const run = page();
    await run.settle();
    type('Weight of K-1-1 (grams)', '11');
    fireEvent.click(link());
    press('Save changes');
    await run.settle();
    expect(run.act.mock.calls.map(([data]) => sent(data))).toEqual([{ pieceId: 'x1', expectedVersion: '1', weight: '11' }]);
    expect(leaving()).toBe(false);
  });
});

describe('adding pieces on a page that is out of date', () => {
  it('reads the page again and keeps what was typed', async () => {
    const run = page();
    run.addPieces.mockResolvedValueOnce({ status: 'error', message: 'This was changed.', reload: true });
    await run.settle();
    type('Weights in grams', '4.2');
    press('Add 1 piece');
    await run.settle();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(box('Weights in grams').value).toBe('4.2');
  });
});

describe('another product on the same screen', () => {
  it('does not take over what was typed for the one before', async () => {
    const run = page();
    await run.settle();
    type('Price of K-1-1', '500');
    run.redraw({ id: 'p2' });
    await run.settle();
    expect(box('Price of K-1-1').value).toBe('');
    expect(screen.queryByText('1 price changed')).not.toBeInTheDocument();
  });
});
