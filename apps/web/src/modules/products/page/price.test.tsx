import { cleanup, fireEvent, screen } from '@testing-library/react';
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
