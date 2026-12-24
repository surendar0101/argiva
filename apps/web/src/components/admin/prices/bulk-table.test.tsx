import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublishState } from '../form-state';
import { BulkTable } from './bulk-table';
import { gstOff, gstOn, pieceRateRow, rounding, saved } from './fixtures';
import type { PieceRateRowView, PublishRowInput } from './types';

const shop = [
  { id: 'rings', name: 'Rings' },
  { id: 'anklets', name: 'Anklets' },
];
const done: PublishState = { status: 'done', mode: 'applied', done: 2, skipped: [], message: 'Saved 2 prices. They apply now.' };
const show = (rows: PieceRateRowView[], over: Partial<Parameters<typeof BulkTable>[0]> = {}) => {
  const publish = vi.fn<(rows: PublishRowInput[]) => Promise<PublishState>>().mockResolvedValue(done);
  render(<BulkTable rows={rows} action={publish} shopCategories={shop} rounding={rounding} gst={gstOff} mode="apply" {...over} />);
  return { publish };
};
const row = (name: RegExp) => within(screen.getByRole('row', { name }));
const tick = (name: RegExp) => userEvent.click(row(name).getByRole('checkbox'));
const changeBy = async (amount: string, unit = 'rupees', direction = 'up') => {
  await userEvent.selectOptions(screen.getByLabelText('In'), unit);
  await userEvent.selectOptions(screen.getByLabelText('Direction'), direction);
  await userEvent.clear(screen.getByLabelText('Amount'));
  if (amount) await userEvent.type(screen.getByLabelText('Amount'), amount);
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('BulkTable', () => {
  it('lists the prices now, none ticked', () => {
    show([pieceRateRow({ productName: 'Toe ring', label: 'Piece T-1' })]);
    expect(row(/Toe ring/).getByTestId('now')).toHaveTextContent('₹800');
    expect(row(/Toe ring/).getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Publish 0 ticked prices' })).toBeDisabled();
  });

  it('says so when there is nothing to change', () => {
    show([]);
    expect(screen.getByText('No piece-rate prices to change yet.')).toBeInTheDocument();
  });

  it('shows the new price of each ticked row before anything is published, in rupees up or down', async () => {
    show([pieceRateRow({ productName: 'Alpha' }), pieceRateRow({ productName: 'Bravo' }), pieceRateRow({ productName: 'Charlie' })]);
    await tick(/Alpha/);
    await tick(/Bravo/);
    await changeBy('100');
    expect(row(/Alpha/).getByTestId('new')).toHaveTextContent('₹900');
    expect(row(/Alpha/).getByTestId('difference')).toHaveTextContent('₹100 more');
    expect(row(/Charlie/).getByTestId('new')).not.toHaveTextContent('₹');
    await changeBy('100', 'rupees', 'down');
    expect(row(/Bravo/).getByTestId('new')).toHaveTextContent('₹700');
    expect(row(/Bravo/).getByTestId('difference')).toHaveTextContent('₹100 less');
  });

  it('changes by a percentage and follows the rounding rule', async () => {
    show([pieceRateRow({ productName: 'Alpha' })], { rounding: { stepPaise: 5000, mode: 'nearest' } });
    await tick(/Alpha/);
    await changeBy('10', 'percent');
    // ₹800 plus 10% is ₹880, to the nearest ₹50.
    expect(row(/Alpha/).getByTestId('new')).toHaveTextContent('₹900');
  });

  it('takes a price typed into a row over the change, ticks the row, and does not round it', async () => {
    show([pieceRateRow({ productName: 'Alpha' })], { rounding: { stepPaise: 5000, mode: 'nearest' } });
    await userEvent.type(screen.getByLabelText(/New price for Alpha, .* in rupees/), '951');
    expect(row(/Alpha/).getByRole('checkbox')).toBeChecked();
    expect(row(/Alpha/).getByTestId('new')).toHaveTextContent('₹951');
    await changeBy('100');
    expect(row(/Alpha/).getByTestId('new')).toHaveTextContent('₹951');
  });

  it('refuses a typed price that cannot be read, in plain words', async () => {
    show([pieceRateRow({ productName: 'Alpha' })]);
    await userEvent.type(screen.getByLabelText(/New price for Alpha/), '12x');
    expect(row(/Alpha/).getByTestId('new')).toHaveTextContent('Enter the amount in digits');
    expect(screen.getByRole('button', { name: 'Publish 0 ticked prices' })).toBeDisabled();
    await userEvent.clear(screen.getByLabelText(/New price for Alpha/));
    await userEvent.type(screen.getByLabelText(/New price for Alpha/), '0');
    expect(row(/Alpha/).getByTestId('new')).toHaveTextContent('Enter a price of more than zero rupees');
  });

  it('refuses a row whose price would be zero or less, says why, and leaves it out of the count', async () => {
    show([pieceRateRow({ productName: 'Alpha' }), pieceRateRow({ productName: 'Bravo', now: saved(200000) })]);
    await tick(/Alpha/);
    await tick(/Bravo/);
    await changeBy('1000', 'rupees', 'down');
    expect(row(/Alpha/).getByTestId('new')).toHaveTextContent('This change would make the price zero or less.');
    expect(row(/Bravo/).getByTestId('new')).toHaveTextContent('₹1,000');
    expect(screen.getByRole('button', { name: 'Publish 1 ticked price' })).toBeInTheDocument();
    expect(screen.getByText('1 ticked price cannot be changed and is left out.')).toBeInTheDocument();
  });

  it('refuses an amount that cannot be read', async () => {
    show([pieceRateRow({ productName: 'Alpha' })]);
    await tick(/Alpha/);
    await changeBy('1,0x');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the amount in digits');
    expect(screen.getByLabelText('Amount')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Publish 0 ticked prices' })).toBeDisabled();
  });

  it('does not offer a price that comes to no change', async () => {
    show([pieceRateRow({ productName: 'Alpha' })]);
    await tick(/Alpha/);
    await changeBy('0');
    expect(row(/Alpha/).getByTestId('new')).toHaveTextContent('No change');
    expect(screen.getByRole('button', { name: 'Publish 0 ticked prices' })).toBeDisabled();
  });

  it('shows what the customer pays when GST is on', async () => {
    show([pieceRateRow({ productName: 'Alpha', now: saved(82400, { beforeGstPaise: 80000 }) })], { gst: gstOn });
    expect(row(/Alpha/).getByTestId('now')).toHaveTextContent('Customer pays ₹824');
    expect(screen.getByLabelText(/New price for Alpha, .* in rupees, before GST/)).toBeInTheDocument();
    await tick(/Alpha/);
    await changeBy('100');
    // ₹900 before GST, ₹27 GST.
    expect(row(/Alpha/).getByTestId('new')).toHaveTextContent('Customer pays ₹927');
    expect(row(/Alpha/).getByTestId('new')).toHaveTextContent('Price before GST ₹900');
    expect(row(/Alpha/).getByTestId('difference')).toHaveTextContent('₹103 more');
  });

  it('with GST off does not talk about GST', () => {
    show([pieceRateRow({ productName: 'Alpha' })]);
    expect(screen.getByLabelText(/New price for Alpha, .* in rupees$/)).toBeInTheDocument();
    expect(screen.queryByText(/GST/)).not.toBeInTheDocument();
  });

  it('filters by shop category and keeps ticks that are hidden', async () => {
    show([pieceRateRow({ productName: 'Ring', shopCategoryId: 'rings' }), pieceRateRow({ productName: 'Anklet', shopCategoryId: 'anklets' })]);
    await tick(/Ring/);
    await userEvent.selectOptions(screen.getByLabelText('Shop category'), 'anklets');
    expect(screen.queryByRole('row', { name: /Ring/ })).not.toBeInTheDocument();
    expect(screen.getByText(/1 ticked price is hidden by the filters/)).toBeInTheDocument();
  });

  it('checks, then sends the price before GST and the final price it showed', async () => {
    const a = pieceRateRow({ productName: 'Alpha', now: saved(82400, { beforeGstPaise: 80000 }) });
    const b = pieceRateRow({ productName: 'Bravo' });
    const { publish } = show([a, b], { gst: gstOn });
    await tick(/Alpha/);
    await userEvent.type(screen.getByLabelText(/New price for Bravo/), '950');
    await changeBy('100');
    await userEvent.click(screen.getByRole('button', { name: 'Publish 2 ticked prices' }));
    expect(publish).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole('region', { name: 'Check before publishing' })).getByRole('button', { name: 'Publish 2 prices' }));
    await waitFor(() => expect(publish).toHaveBeenCalled());
    expect(publish.mock.calls[0]![0]).toEqual([
      { target: a.target, expectedVersion: 3, expectedFinalPaise: 92700, typedPricePaise: 90000 },
      { target: b.target, expectedVersion: 3, expectedFinalPaise: 97900, typedPricePaise: 95000 },
    ]);
    expect(await screen.findByText('Saved 2 prices. They apply now.')).toBeInTheDocument();
  });

  describe('after a publish', () => {
    const props = (publish: ReturnType<typeof show>['publish']) =>
      ({ action: publish, shopCategories: shop, rounding, gst: gstOff, mode: 'apply' }) as const;

    it('unticks the rows that were sent and clears what was typed, so +10% cannot be applied twice', async () => {
      const a = pieceRateRow({ productName: 'Alpha' });
      const b = pieceRateRow({ productName: 'Bravo' });
      const publish = vi.fn<(rows: PublishRowInput[]) => Promise<PublishState>>().mockResolvedValue(done);
      const { rerender } = render(<BulkTable rows={[a, b]} {...props(publish)} />);
      await tick(/Alpha/);
      await userEvent.type(screen.getByLabelText(/New price for Bravo/), '950');
      await changeBy('10', 'percent');
      await userEvent.click(screen.getByRole('button', { name: 'Publish 2 ticked prices' }));
      await userEvent.click(screen.getByRole('button', { name: 'Publish 2 prices' }));
      await screen.findByText('Saved 2 prices. They apply now.');
      // The page is read again: new prices, new versions.
      rerender(
        <BulkTable
          rows={[
            { ...a, now: saved(88000), expectedVersion: 4 },
            { ...b, now: saved(95000), expectedVersion: 4 },
          ]}
          {...props(publish)}
        />,
      );
      expect(screen.getAllByRole('checkbox').filter((box) => (box as HTMLInputElement).checked)).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'Publish 0 ticked prices' })).toBeDisabled();
      expect(screen.getByLabelText('Amount')).toHaveValue('');
      expect(screen.getByLabelText(/New price for Bravo/)).toHaveValue('');
    });

    it('on an error answer keeps the ticks and what was typed', async () => {
      const publish = vi.fn<(rows: PublishRowInput[]) => Promise<PublishState>>().mockResolvedValue({ status: 'error', message: 'Something went wrong.' });
      render(<BulkTable rows={[pieceRateRow({ productName: 'Alpha' })]} {...props(publish)} />);
      await tick(/Alpha/);
      await changeBy('100');
      await userEvent.click(screen.getByRole('button', { name: 'Publish 1 ticked price' }));
      await userEvent.click(screen.getByRole('button', { name: 'Publish 1 price' }));
      await screen.findByRole('alert');
      expect(row(/Alpha/).getByRole('checkbox')).toBeChecked();
      expect(screen.getByLabelText('Amount')).toHaveValue('100');
    });

    it('sends the rest next time: 205 ticked, the second publish sends exactly the other 5, with the amount kept until then', async () => {
      const many = Array.from({ length: 205 }, (_, i) => pieceRateRow({ productName: `Item ${String(i).padStart(3, '0')}` }));
      const publish = vi.fn<(rows: PublishRowInput[]) => Promise<PublishState>>().mockResolvedValue(done);
      render(<BulkTable rows={many} {...props(publish)} />);
      await userEvent.click(screen.getByRole('button', { name: 'Tick all shown' }));
      await changeBy('100');
      await userEvent.click(screen.getByRole('button', { name: 'Publish 200 of 205 ticked prices' }));
      await userEvent.click(screen.getByRole('button', { name: 'Publish 200 prices' }));
      await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
      await screen.findByText('Saved 2 prices. They apply now.');
      expect(screen.getByLabelText('Amount')).toHaveValue('100');
      await userEvent.click(screen.getByRole('button', { name: 'Publish 5 ticked prices' }));
      await userEvent.click(screen.getByRole('button', { name: 'Publish 5 prices' }));
      await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));
      expect(publish.mock.calls[1]![0].map((sent) => sent.target)).toEqual(many.slice(200).map((one) => one.target));
      await waitFor(() => expect(screen.getByLabelText('Amount')).toHaveValue(''));
      // 205 rows are slow to draw and click through on a busy computer.
    }, 20_000);
  });

  it('says how many prices go up and down, and how many waiting requests are replaced', async () => {
    show([pieceRateRow({ productName: 'Alpha', waitingRequest: true }), pieceRateRow({ productName: 'Bravo' })]);
    await tick(/Alpha/);
    await tick(/Bravo/);
    await userEvent.type(screen.getByLabelText(/New price for Bravo/), '700');
    await changeBy('100');
    await userEvent.click(screen.getByRole('button', { name: 'Publish 2 ticked prices' }));
    const check = within(screen.getByRole('region', { name: 'Check before publishing' }));
    expect(check.getByText('1 price goes up and 1 price goes down.')).toBeInTheDocument();
    expect(check.getByText('1 waiting request will be replaced.')).toBeInTheDocument();
  });
});
