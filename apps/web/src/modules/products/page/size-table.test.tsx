import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { product } from '../../../components/admin/products/fixtures';
import type { ProductSizeView, ProductView } from '../../../server/admin/product-reads';
import { toPageProduct } from './page-product';
import { setup, type Given } from './test-page';

vi.mock('next/navigation', () => ({ useRouter: () => router }));
const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const price = (before: number) =>
  ({ beforeGstPaise: before, finalPaise: before, handSet: true, input: { gst: { enabled: false } } }) as unknown as ProductSizeView['price'];
const size = (value: string, over: Partial<ProductSizeView> = {}): ProductSizeView => ({
  id: `z${value}`,
  sizeValueId: `v${value}`,
  label: value,
  quantity: 0,
  weightCentigrams: null,
  price: null,
  version: 1,
  priceVersion: 1,
  ...over,
});
const counted: Partial<ProductView> = { tracking: 'count', method: 'piece_rate', silverCategoryId: null, pieces: [] };
// Size 12 is made; 14 is on the list and not made yet.
const two = [size('12', { quantity: 2, price: price(120000) })];
const page = (given: Given = {}) => setup({ ...given, over: { ...counted, sizes: two, ...given.over } });

const box = (name: string) => screen.getByLabelText<HTMLInputElement>(name, { selector: 'input' });
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await Promise.resolve();
};

describe('the size table', () => {
  it('saves every changed row with one Save and counts them', async () => {
    const run = page();
    await run.settle();
    type('How many of size 12', '5');
    fireEvent.click(box('Make size 14'));
    type('How many of size 14', '3');
    type('Price of size 14', '1,500');
    await press('Save 2 sizes');
    await run.settle();
    expect(run.saveTable).toHaveBeenCalledTimes(1);
    expect(run.saveTable.mock.calls[0]![0]).toMatchObject({
      productId: 'p1',
      expectedVersion: 2,
      rows: [
        { sizeValueId: 'v12', ticked: true, quantity: 5, expectedVersion: 1 },
        { sizeValueId: 'v14', ticked: true, quantity: 3, expectedVersion: null, price: { paise: 150000 } },
      ],
    });
    // A price that was not touched is not sent.
    expect(run.saveTable.mock.calls[0]![0].rows[0]).not.toHaveProperty('price');
    expect(screen.getByText('Saved 2 sizes.')).toBeInTheDocument();
  });

  it('tells a Manager that prices are sent', async () => {
    const run = page({ role: 'manager' });
    await run.settle();
    type('Price of size 12', '1300');
    type('Price of size 14', '1400');
    fireEvent.click(box('Make size 14'));
    type('Price of size 14', '1400');
    expect(screen.getByRole('button', { name: 'Save stock and send 2 prices' })).toBeInTheDocument();
  });

  it('shows an Editor no price and sends none', async () => {
    const run = page({ role: 'catalog_editor', over: { state: 'published' } });
    await run.settle();
    expect(screen.queryByLabelText('Price of size 12')).not.toBeInTheDocument();
    expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
    expect(box('Make size 14')).toBeDisabled();
    type('How many of size 12', '7');
    await press('Save 1 size');
    await run.settle();
    expect(run.saveTable.mock.calls[0]![0].rows).toEqual([
      { sizeValueId: 'v12', ticked: true, quantity: 7, weightCentigrams: null, expectedVersion: 1 },
    ]);
  });

  it('will not untick a size that has stock', async () => {
    const run = page();
    await run.settle();
    expect(box('Make size 12')).toBeDisabled();
    expect(screen.getByText('Has stock')).toBeInTheDocument();
  });

  it('keeps a refused row as typed with its message and saves the others', async () => {
    const run = page();
    run.saveTable.mockResolvedValueOnce({
      ok: true,
      version: 2,
      rows: [
        { sizeValueId: 'v12', ok: false, message: 'Enter a price of at most ₹1.' },
        { sizeValueId: 'v14', ok: true },
      ],
    });
    await run.settle();
    type('Price of size 12', '9999');
    fireEvent.click(box('Make size 14'));
    type('How many of size 14', '1');
    await press('Save 2 sizes');
    await run.settle();
    expect(screen.getByText('Enter a price of at most ₹1.')).toBeInTheDocument();
    expect(screen.getByText('Saved 1. Size 12: Enter a price of at most ₹1.')).toBeInTheDocument();
    expect(box('Price of size 12').value).toBe('9999');
  });

  it('names a row that cannot be read and sends the rest', async () => {
    const run = page();
    await run.settle();
    type('How many of size 12', '1.5');
    fireEvent.click(box('Make size 14'));
    await press('Save 2 sizes');
    await run.settle();
    expect(screen.getByText('Enter a whole number from 0 to 100000.')).toBeInTheDocument();
    expect(run.saveTable.mock.calls[0]![0].rows).toHaveLength(1);
  });

  it('keeps what was typed when the sign-in has ended or another person is signed in', async () => {
    const run = page();
    run.saveTable.mockResolvedValueOnce({ ok: false, reason: 'signed_out', message: 'You are signed out, so nothing was saved.' });
    await run.settle();
    type('How many of size 12', '9');
    await press('Save 1 size');
    await run.settle();
    expect(screen.getByText('You are signed out, so nothing was saved.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in again' })).toBeInTheDocument();
    expect(box('How many of size 12').value).toBe('9');
  });

  it('sends the same Save again, token and all, after no answer', async () => {
    const run = page();
    run.saveTable.mockRejectedValueOnce(new Error('network'));
    await run.settle();
    type('How many of size 12', '9');
    await press('Save 1 size');
    await run.settle();
    expect(screen.getByText(/could not be reached/)).toBeInTheDocument();
    await press('Save 1 size');
    await run.settle();
    expect(run.saveTable.mock.calls[1]![0]).toEqual(run.saveTable.mock.calls[0]![0]);
  });

  it('does not write over a row someone else changed until the person says so', async () => {
    const run = page();
    await run.settle();
    type('How many of size 12', '9');
    run.redraw({ version: 2, sizes: [size('12', { quantity: 4, price: price(120000), version: 2 })] });
    await run.settle();
    const row = box('How many of size 12').closest('tr')!;
    expect(within(row).getByText(/changed since you started typing. Saved now: 4 in stock/)).toBeInTheDocument();
    await press('Save 1 size');
    await run.settle();
    expect(run.saveTable).not.toHaveBeenCalled();
    fireEvent.click(within(row).getByRole('button', { name: 'Keep mine for size 12' }));
    await press('Save 1 size');
    await run.settle();
    expect(run.saveTable.mock.calls[0]![0].rows[0]).toMatchObject({ quantity: 9, expectedVersion: 2 });
  });

  it('fills every ticked row with the same price', async () => {
    const run = page();
    await run.settle();
    fireEvent.click(box('Make size 14'));
    type('Same price for all ticked', '999');
    await press('Fill');
    expect(box('Price of size 12').value).toBe('999');
    expect(box('Price of size 14').value).toBe('999');
  });

  it('cannot be saved offline', async () => {
    const run = page();
    await run.settle();
    type('How many of size 12', '9');
    run.online.set(false);
    await run.settle();
    expect(screen.getByRole('button', { name: 'Save 1 size' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('Needs a connection').length).toBeGreaterThan(0);
  });

  it('asks before leaving with unsaved rows and says nothing otherwise', async () => {
    const run = page();
    await run.settle();
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    type('How many of size 12', '9');
    expect(leave()).toBe(true);
    type('How many of size 12', '2');
    expect(leave()).toBe(false);
  });
});

describe('what the table is given and asks for', () => {
  it('gives an Editor’s page no amount at all', () => {
    const view = { ...product, tracking: 'count' as const, sizes: [size('12', { price: price(120000) })], pieces: [] };
    const given = toPageProduct(view, 'catalog_editor');
    expect(JSON.stringify(given)).not.toContain('120000');
    expect(given.sizes[0]).toMatchObject({ priced: true, price: null, waiting: null });
  });

  it('asks for the page again after a refusal that says it is out of date', async () => {
    const run = page();
    run.saveTable.mockResolvedValueOnce({ ok: false, reason: 'stale', message: 'This was changed. Reload.' });
    await run.settle();
    type('How many of size 12', '9');
    await press('Save 1 size');
    await run.settle();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(box('How many of size 12').value).toBe('9');
  });

  it('saves from the leaving sheet, and stays where a row is refused', async () => {
    const run = page();
    run.saveTable.mockResolvedValueOnce({ ok: true, version: 2, rows: [{ sizeValueId: 'v12', ok: false, message: 'No.' }] });
    await run.settle();
    type('How many of size 12', '9');
    fireEvent.click(screen.getByRole('link', { name: 'Back to products' }));
    expect(screen.getByRole('dialog', { name: '1 row not saved' })).toBeInTheDocument();
    await press('Save changes');
    await run.settle();
    expect(run.saveTable).toHaveBeenCalledTimes(1);
    expect(screen.getByText('No.')).toBeInTheDocument();
  });
});

const link = () => screen.getByRole('link', { name: 'Back to products' });

describe('a row whose stock was saved and price refused', () => {
  const refused = {
    ok: true as const,
    version: 2,
    rows: [{ sizeValueId: 'v12', ok: false, message: 'Stock saved. Enter a price of at most ₹1.' }],
  };
  const read = (quantity: number, version: number, paise = 120000, priceVersion = 1) => ({
    version: 2,
    sizes: [size('12', { quantity, version, price: price(paise), priceVersion })],
  });
  async function partly() {
    const run = page();
    run.saveTable.mockResolvedValueOnce(refused);
    await run.settle();
    type('How many of size 12', '9');
    type('Price of size 12', '9999');
    await press('Save 1 size');
    await run.settle();
    return run;
  }

  it('builds on what was saved once, and then notices a colleague', async () => {
    const run = await partly();
    run.redraw(read(9, 2));
    await run.settle();
    expect(screen.queryByText(/changed since you started/)).not.toBeInTheDocument();
    run.redraw(read(4, 3));
    await run.settle();
    expect(screen.getByText(/changed since you started typing. Saved now: 4 in stock/)).toBeInTheDocument();
    await press('Save 1 size');
    await run.settle();
    expect(run.saveTable).toHaveBeenCalledTimes(1);
  });

  it('notices a colleague’s change already in the first read, and Keep mine keeps only what is mine', async () => {
    const run = await partly();
    run.redraw(read(4, 3));
    await run.settle();
    expect(screen.getByText(/changed since you started typing. Saved now: 4 in stock/)).toBeInTheDocument();
    await press('Keep mine for size 12');
    expect(box('How many of size 12').value).toBe('4');
    expect(box('Price of size 12').value).toBe('9999');
    await press('Save 1 size');
    await run.settle();
    expect(run.saveTable.mock.calls[1]![0].rows[0]).toMatchObject({ quantity: 4, expectedVersion: 3, price: { paise: 999900 } });
  });
});

describe('a new weight on a size with a saved price', () => {
  const weighed = { method: 'calculator' as const, sizes: [size('12', { quantity: 2, price: price(120000), weightCentigrams: 500 })] };

  it('says to check the price and sends the price in the box', async () => {
    const run = page({ over: weighed });
    await run.settle();
    expect(screen.queryByText('The weight changed. Check the price.')).not.toBeInTheDocument();
    type('Weight of size 12 in grams', '7');
    expect(screen.getByText('The weight changed. Check the price.')).toBeInTheDocument();
    await press('Save 1 size');
    await run.settle();
    expect(run.saveTable.mock.calls[0]![0].rows[0]).toMatchObject({ weightCentigrams: 700, price: { paise: 120000, expectedVersion: 1 } });
  });

  it('refuses an empty price box at the row', async () => {
    const run = page({ over: weighed });
    await run.settle();
    type('Weight of size 12 in grams', '7');
    type('Price of size 12', '');
    await press('Save 1 size');
    await run.settle();
    expect(run.saveTable).not.toHaveBeenCalled();
    expect(screen.getByText('Type a price. A price cannot be removed here.')).toBeInTheDocument();
  });

  it('does not send over a price someone changed meanwhile without asking', async () => {
    const run = page({ over: weighed });
    await run.settle();
    type('Weight of size 12 in grams', '7');
    run.redraw({ sizes: [size('12', { quantity: 2, price: price(130000), weightCentigrams: 500, priceVersion: 2 })] });
    await run.settle();
    expect(screen.getByText(/changed since you started typing/)).toBeInTheDocument();
    await press('Keep mine for size 12');
    expect(box('Price of size 12').value).toBe('1300');
  });
});

describe('a price written another way', () => {
  it('is not counted as a price, and goes when the box is left', async () => {
    const run = page({ role: 'manager' });
    await run.settle();
    type('Price of size 12', '1,200');
    expect(screen.queryByRole('button', { name: /send 1 price/ })).not.toBeInTheDocument();
    fireEvent.blur(box('Price of size 12'));
    expect(box('Price of size 12').value).toBe('1200');
    expect(screen.queryByText('1 row changed')).not.toBeInTheDocument();
  });
});

describe('leaving a one-off product', () => {
  const oneOff: Partial<ProductView> = {
    tracking: 'piece',
    pieces: [
      { id: 'x1', sizeId: 'z12', code: 'K-1-1', weightCentigrams: 1000, state: 'waiting_price', lineOverrides: [], price: null, version: 1, priceVersion: 1 },
    ],
  };

  it('leaves after Save prices', async () => {
    const run = page({ over: oneOff });
    await run.settle();
    type('Price of K-1-1', '500');
    const followed = vi.fn((event: Event) => event.preventDefault());
    link().addEventListener('click', followed);
    fireEvent.click(link());
    await press('Save prices');
    await run.settle();
    expect(run.savePrice).toHaveBeenCalledTimes(1);
    expect(followed).toHaveBeenCalledTimes(1);
  });

  it('does not leave a field the device cannot keep behind after saving', async () => {
    const run = page({ over: oneOff, noDevice: true });
    await run.settle();
    fireEvent.change(screen.getByLabelText('Name', { selector: 'input' }), { target: { value: 'Kada 2' } });
    fireEvent.blur(screen.getByLabelText('Name', { selector: 'input' }));
    await run.settle();
    await run.answer({ status: 'refused', message: 'No.' } as never);
    type('Price of K-1-1', '500');
    const followed = vi.fn((event: Event) => event.preventDefault());
    link().addEventListener('click', followed);
    fireEvent.click(link());
    await press('Save prices');
    await run.settle();
    expect(run.savePrice).toHaveBeenCalledTimes(1);
    expect(followed).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: '1 change not saved' })).toBeInTheDocument();
  });
});

const calculated = { method: 'calculator' as const, sizes: [size('12', { quantity: 2, weightCentigrams: 500, priceVersion: 3 })] };
const sentRows = (run: ReturnType<typeof page>) => run.saveTable.mock.calls[0]![0].rows;

describe('the price version that goes with a new weight', () => {
  it.each(['owner', 'manager', 'catalog_editor'] as const)('is sent by an %s with a new weight on a size that is made', async (role) => {
    const run = page({ role, over: calculated });
    await run.settle();
    type('Weight of size 12 in grams', '7');
    await press('Save 1 size');
    await run.settle();
    expect(sentRows(run)[0]).toMatchObject({ weightCentigrams: 700, seenPriceVersion: 3 });
    expect(sentRows(run)[0]).not.toHaveProperty('price');
  });

  it('is the one seen when the typing began, kept until Keep mine', async () => {
    const run = page({ over: calculated });
    await run.settle();
    type('Weight of size 12 in grams', '7');
    run.redraw({ sizes: [size('12', { quantity: 2, weightCentigrams: 500, priceVersion: 4, price: price(130000) })] });
    await run.settle();
    await press('Keep mine for size 12');
    await press('Save 1 size');
    await run.settle();
    expect(sentRows(run)[0]).toMatchObject({ weightCentigrams: 700, seenPriceVersion: 4 });
  });

  it('is not sent with stock alone, nor for a size being made', async () => {
    const run = page({ over: calculated });
    await run.settle();
    type('How many of size 12', '9');
    fireEvent.click(box('Make size 14'));
    type('Weight of size 14 in grams', '7');
    await press('Save 2 sizes');
    await run.settle();
    for (const row of sentRows(run)) expect(row).not.toHaveProperty('seenPriceVersion');
  });
});

describe('unticking a size', () => {
  const bare = (over: object = {}) => ({ sizes: [size('12', { quantity: 0, price: null, priceVersion: 3, ...over })] });

  it('says which price was seen', async () => {
    const run = page({ over: bare() });
    await run.settle();
    fireEvent.click(box('Make size 12'));
    await press('Save 1 size');
    await run.settle();
    expect(sentRows(run)[0]).toMatchObject({ ticked: false, seenPriceVersion: 3 });
  });

  it('is asked about again when a colleague has priced it meanwhile', async () => {
    const run = page({ over: bare() });
    await run.settle();
    fireEvent.click(box('Make size 12'));
    run.redraw(bare({ price: price(130000), priceVersion: 4 }));
    await run.settle();
    expect(screen.getByRole('button', { name: 'Keep mine for size 12' })).toBeInTheDocument();
  });
});

describe('a typed weight whose box has since been locked', () => {
  const LIVE = 'The weight you typed was not kept: this product is live now, so only the Owner or a Manager can change it.';
  const PRICED = 'The weight you typed was not kept: this size has a price now, so only the Owner can change it.';
  const colleaguePriced = { sizes: [size('12', { quantity: 2, weightCentigrams: 500, priceVersion: 4, price: price(130000) })] };

  it('is let go with its reason when the product goes live for an Editor, and the stock is saved', async () => {
    const run = page({ role: 'catalog_editor', over: calculated });
    await run.settle();
    type('Weight of size 12 in grams', '7');
    type('How many of size 12', '9');
    run.redraw({ state: 'published' });
    await run.settle();
    expect(box('Weight of size 12 in grams')).toBeDisabled();
    expect(box('Weight of size 12 in grams').value).toBe('5');
    expect(box('How many of size 12').value).toBe('9');
    expect(screen.getAllByText(LIVE)).toHaveLength(1);
    await press('Save 1 size');
    await run.settle();
    expect(sentRows(run)).toEqual([{ sizeValueId: 'v12', ticked: true, quantity: 9, weightCentigrams: 500, expectedVersion: 1 }]);
    expect(screen.queryByText(LIVE)).not.toBeInTheDocument();
  });

  it('leaves nothing unsaved where the weight was all that was typed, and still says why', async () => {
    const run = page({ role: 'manager', over: calculated });
    await run.settle();
    type('Weight of size 12 in grams', '7');
    run.redraw(colleaguePriced);
    await run.settle();
    expect(screen.getByText(PRICED)).toBeInTheDocument();
    expect(box('Weight of size 12 in grams').value).toBe('5');
    expect(screen.queryByText('1 row changed')).not.toBeInTheDocument();
    expect(screen.queryByText(/changed since you started/)).not.toBeInTheDocument();
  });

  it('keeps the typed price of a Manager, who can Keep mine and save it', async () => {
    const run = page({ role: 'manager', over: calculated });
    await run.settle();
    type('Weight of size 12 in grams', '7');
    type('Price of size 12', '1400');
    run.redraw(colleaguePriced);
    await run.settle();
    await press('Keep mine for size 12');
    expect(box('Weight of size 12 in grams').value).toBe('5');
    expect(screen.getByText(PRICED)).toBeInTheDocument();
    await press('Save stock and send 1 price');
    await run.settle();
    expect(sentRows(run)[0]).toMatchObject({ weightCentigrams: 500, price: { paise: 140000, expectedVersion: 4 } });
    expect(sentRows(run)[0]).not.toHaveProperty('seenPriceVersion');
  });
});

describe('typing for counted stock after the product became one-off pieces', () => {
  it('is listed as not saved and is not sent', async () => {
    const run = page();
    await run.settle();
    type('How many of size 12', '9');
    type('Price of size 12', '1300');
    run.redraw({ tracking: 'piece' });
    await run.settle();
    const left = screen.getByRole('group', { name: 'Not saved' });
    expect(within(left).getByText('12: how many 9, price 1300', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText('1 row changed')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save sizes' }));
    await run.settle();
    expect(run.saveTable).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Saved/)).not.toBeInTheDocument();
  });
});

describe('Keep mine on a size someone else removed', () => {
  const AGAIN = 'Someone else removed this size. Saving adds it again.';

  it('says that saving adds it again', async () => {
    const run = page();
    await run.settle();
    type('How many of size 12', '9');
    run.redraw({ sizes: [] });
    await run.settle();
    expect(screen.queryByText(AGAIN)).not.toBeInTheDocument();
    await press('Keep mine for size 12');
    expect(screen.getByText(AGAIN)).toBeInTheDocument();
  });

  it('says nothing of the kind for a size being made', async () => {
    const run = page();
    await run.settle();
    fireEvent.click(box('Make size 14'));
    expect(screen.queryByText(AGAIN)).not.toBeInTheDocument();
  });
});
