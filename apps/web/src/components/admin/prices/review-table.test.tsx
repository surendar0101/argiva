import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublishState } from '../form-state';
import { priced, reviewRow, saved, unpriced } from './fixtures';
import { ReviewTable } from './review-table';
import type { PublishRowInput, ReviewRowView } from './types';

const shop = [
  { id: 'bangles', name: 'Bangles' },
  { id: 'rings', name: 'Rings' },
];
const silver = [
  { id: 'silver-925', name: '92.5 silver' },
  { id: 'silver-oxid', name: 'Oxidised' },
];
const done: PublishState = { status: 'done', mode: 'applied', done: 1, skipped: [], message: 'Saved 1 price. They apply now.' };
const action = (state: PublishState = done) => vi.fn<(rows: PublishRowInput[]) => Promise<PublishState>>().mockResolvedValue(state);

const show = (rows: ReviewRowView[], over: Partial<Parameters<typeof ReviewTable>[0]> = {}) => {
  const publish = action();
  const view = render(
    <ReviewTable rows={rows} action={publish} shopCategories={shop} silverCategories={silver} gstOn={false} mode="apply" {...over} />,
  );
  return { publish, view };
};
const row = (name: RegExp) => within(screen.getByRole('row', { name }));
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ReviewTable rows', () => {
  it('shows the product, the price now, the new price and the difference in words', () => {
    show([reviewRow({ productName: 'Kada', productCode: 'K-1', label: 'Size 12' })]);
    const kada = row(/Kada/);
    expect(kada.getByText('K-1')).toBeInTheDocument();
    expect(kada.getByText('Size 12')).toBeInTheDocument();
    expect(kada.getByTestId('now')).toHaveTextContent('₹1,200');
    expect(kada.getByTestId('new')).toHaveTextContent('₹1,320');
    expect(kada.getByTestId('difference')).toHaveTextContent('₹120 more');
    expect(kada.getByRole('checkbox', { name: /Kada, Size 12/ })).toBeChecked();
  });

  it('says less, and no change, in words', () => {
    show([
      reviewRow({ productName: 'Lower', calculated: priced(119500) }),
      reviewRow({ productName: 'Same', handSet: true, selected: false, now: saved(120000, { handSet: true }), kept: priced(120000), calculated: priced(125000) }),
    ]);
    expect(row(/Lower/).getByTestId('difference')).toHaveTextContent('₹5 less');
    expect(row(/Same/).getByTestId('difference')).toHaveTextContent('No change');
  });

  it('with GST on says which amount is which; with GST off shows just the price', () => {
    const rows = [reviewRow({ now: saved(123600, { beforeGstPaise: 120000 }), calculated: priced(136000, 132039) })];
    const { view } = show(rows, { gstOn: true });
    expect(screen.getByTestId('now')).toHaveTextContent('Customer pays ₹1,236');
    expect(screen.getByTestId('now')).toHaveTextContent('Price before GST ₹1,200');
    expect(screen.getByTestId('new')).toHaveTextContent('Customer pays ₹1,360');
    view.unmount();
    show(rows);
    expect(screen.getByTestId('now')).not.toHaveTextContent(/GST|Customer pays/);
    expect(screen.getByTestId('new')).not.toHaveTextContent(/GST|Customer pays/);
  });

  it('marks a typed price, starts it unticked and offers to keep it or use the calculated price', async () => {
    const typed = reviewRow({
      productName: 'Typed ring',
      handSet: true,
      selected: false,
      now: saved(100000, { handSet: true }),
      kept: priced(103000, 103000),
      calculated: priced(131000),
    });
    show([typed]);
    const ring = row(/Typed ring/);
    expect(ring.getByText('Typed price')).toBeInTheDocument();
    expect(ring.getByRole('checkbox')).not.toBeChecked();
    expect(ring.getByRole('radio', { name: 'Keep my price' })).toBeChecked();
    expect(ring.getByTestId('new')).toHaveTextContent('₹1,030');
    await userEvent.click(ring.getByRole('radio', { name: 'Use calculated price' }));
    expect(ring.getByTestId('new')).toHaveTextContent('₹1,310');
    expect(ring.getByTestId('difference')).toHaveTextContent('₹310 more');
  });

  it('gives a row with no result its reason and no tick', () => {
    show([reviewRow({ productName: 'No weight', selected: false, calculated: unpriced('Add the weight to get a price.') })]);
    const none = row(/No weight/);
    expect(none.getByText('Add the weight to get a price.')).toBeInTheDocument();
    expect(none.getByRole('checkbox')).toBeDisabled();
    expect(none.getByRole('checkbox')).not.toBeChecked();
  });

  it('marks a price that has a request waiting', () => {
    show([reviewRow({ productName: 'Asked', waitingRequest: true })]);
    expect(row(/Asked/).getByText('Waiting for the Owner')).toBeInTheDocument();
  });

  it('says so when nothing is out of date', () => {
    show([]);
    expect(screen.getByText('Every price is up to date.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Publish/ })).not.toBeInTheDocument();
  });
});

describe('ReviewTable filters', () => {
  const rows = () => [
    reviewRow({ productName: 'Kada', productCode: 'K-9', shopCategoryId: 'bangles', silverCategoryId: 'silver-925' }),
    reviewRow({ productName: 'Ring', productCode: 'R-1', shopCategoryId: 'rings', silverCategoryId: 'silver-oxid' }),
    reviewRow({ productName: 'Chain', productCode: 'C-1', shopCategoryId: 'bangles', silverCategoryId: 'silver-oxid' }),
  ];
  const shown = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getByRole('checkbox').getAttribute('aria-label'));

  it('filters by shop category, silver category and search, and never unticks', async () => {
    show(rows());
    expect(screen.getByRole('button', { name: 'Publish 3 ticked prices' })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Shop category'), 'rings');
    expect(shown()).toEqual([expect.stringContaining('Ring')]);
    expect(screen.getByRole('button', { name: 'Publish 3 ticked prices' })).toBeInTheDocument();
    expect(screen.getByText(/2 ticked prices are hidden by the filters/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Shop category'), '');
    await userEvent.selectOptions(screen.getByLabelText('Silver category'), 'silver-oxid');
    expect(shown()).toHaveLength(2);
    await userEvent.selectOptions(screen.getByLabelText('Silver category'), '');
    await userEvent.type(screen.getByLabelText('Search by name or code'), 'k-9');
    expect(shown()).toEqual([expect.stringContaining('Kada')]);
    await userEvent.clear(screen.getByLabelText('Search by name or code'));
    expect(shown()).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Publish 3 ticked prices' })).toBeInTheDocument();
  });

  it('says when no price matches the filters', async () => {
    show(rows());
    await userEvent.type(screen.getByLabelText('Search by name or code'), 'zzz');
    expect(screen.getByText('No price matches the filters.')).toBeInTheDocument();
  });

  it('ticks and unticks the prices shown, leaving the hidden ones as they are', async () => {
    show(rows());
    await userEvent.selectOptions(screen.getByLabelText('Shop category'), 'bangles');
    await click('Untick all shown');
    expect(screen.getByRole('button', { name: 'Publish 1 ticked price' })).toBeInTheDocument();
    await click('Tick all shown');
    expect(screen.getByRole('button', { name: 'Publish 3 ticked prices' })).toBeInTheDocument();
  });

  it('hides the silver category filter when there is nothing to choose', () => {
    show(rows(), { silverCategories: [] });
    expect(screen.queryByLabelText('Silver category')).not.toBeInTheDocument();
  });
});

describe('ReviewTable publishing', () => {
  const typed = (over: Partial<ReviewRowView> = {}) =>
    reviewRow({ handSet: true, selected: false, now: saved(100000, { handSet: true }), kept: priced(103000), calculated: priced(131000), ...over });

  it('asks first, with the counts and the typed prices that will be replaced, then sends what was seen', async () => {
    const calc = reviewRow({ productName: 'Calc' });
    const keep = typed({ productName: 'Keep' });
    const replace = typed({ productName: 'Replace' });
    const { publish } = show([calc, keep, replace]);
    await userEvent.click(within(screen.getByRole('row', { name: /Keep/ })).getByRole('checkbox'));
    await userEvent.click(within(screen.getByRole('row', { name: /Replace/ })).getByRole('checkbox'));
    await userEvent.click(within(screen.getByRole('row', { name: /Replace/ })).getByRole('radio', { name: 'Use calculated price' }));
    await click('Publish 3 ticked prices');
    expect(publish).not.toHaveBeenCalled();
    const confirmation = screen.getByRole('region', { name: 'Check before publishing' });
    expect(confirmation).toHaveTextContent('3 prices will be saved and apply now.');
    expect(confirmation).toHaveTextContent('1 typed price will be replaced by the calculated price.');
    await userEvent.click(within(confirmation).getByRole('button', { name: 'Publish 3 prices' }));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    expect(publish.mock.calls[0]![0]).toEqual([
      { target: calc.target, expectedVersion: 2, expectedFinalPaise: 132000 },
      { target: keep.target, expectedVersion: 2, expectedFinalPaise: 103000, typedPricePaise: 100000 },
      { target: replace.target, expectedVersion: 2, expectedFinalPaise: 131000 },
    ]);
  });

  it('can go back without sending anything', async () => {
    const { publish } = show([reviewRow()]);
    await click('Publish 1 ticked price');
    await click('Go back');
    expect(screen.queryByRole('region', { name: 'Check before publishing' })).not.toBeInTheDocument();
    expect(publish).not.toHaveBeenCalled();
  });

  it('words it as a request for a Manager', async () => {
    show([reviewRow()], { mode: 'request' });
    await click('Publish 1 ticked price');
    expect(screen.getByRole('region', { name: 'Check before publishing' })).toHaveTextContent(
      '1 price will be sent to the Owner for approval. Nothing changes until the Owner approves it.',
    );
  });

  it('has nothing to publish with nothing ticked', async () => {
    show([reviewRow()]);
    await click('Untick all shown');
    expect(screen.getByRole('button', { name: 'Publish 0 ticked prices' })).toBeDisabled();
  });

  it('publishes the first 200 shown and says how many are left', async () => {
    const many = Array.from({ length: 205 }, (_, i) => reviewRow({ productName: `Item ${String(i).padStart(3, '0')}` }));
    const { publish } = show(many);
    expect(screen.getByText('Publish up to 200 at a time. The first 200 shown will be published; 5 stay ticked for next time.')).toBeInTheDocument();
    await click('Publish 200 of 205 ticked prices');
    await userEvent.click(screen.getByRole('button', { name: 'Publish 200 prices' }));
    await waitFor(() => expect(publish).toHaveBeenCalled());
    const sent = publish.mock.calls[0]![0];
    expect(sent).toHaveLength(200);
    expect(sent[0]!.target).toEqual(many[0]!.target);
    expect(sent[199]!.target).toEqual(many[199]!.target);
  });

  it('unticks every row that was sent, skipped ones too, so a second press cannot send them again', async () => {
    const a = reviewRow({ productName: 'Alpha' });
    const b = reviewRow({ productName: 'Bravo' });
    const publish = action({
      status: 'done',
      mode: 'requested',
      done: 1,
      skipped: [{ name: 'Bravo, Size 12', message: 'This price changed while you were looking. Review it again.' }],
      message: 'Sent 1 price for approval.',
    });
    const props = { action: publish, shopCategories: shop, silverCategories: silver, gstOn: false, mode: 'request' } as const;
    const { rerender } = render(<ReviewTable rows={[a, b]} {...props} />);
    await click('Publish 2 ticked prices');
    await click('Send 2 prices for approval');
    await screen.findByText('Sent 1 price for approval.');
    // A Manager's rows are still listed after the page is read again, with the versions they have now.
    rerender(<ReviewTable rows={[{ ...a, expectedVersion: 3 }, { ...b, expectedVersion: 3 }]} {...props} />);
    expect(screen.getAllByRole('checkbox').filter((box) => (box as HTMLInputElement).checked)).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Publish 0 ticked prices' })).toBeDisabled();
  });

  it('on an error answer unticks nothing', async () => {
    show([reviewRow(), reviewRow({ productName: 'Other' })], { action: action({ status: 'error', message: 'Something went wrong.' }) });
    await click('Publish 2 ticked prices');
    await click('Publish 2 prices');
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Publish 2 ticked prices' })).toBeInTheDocument();
  });

  it('sends the rest next time: 205 ticked, the second publish sends exactly the other 5', async () => {
    const many = Array.from({ length: 205 }, (_, i) => reviewRow({ productName: `Item ${String(i).padStart(3, '0')}` }));
    const { publish } = show(many, { mode: 'request' });
    await click('Publish 200 of 205 ticked prices');
    await userEvent.click(screen.getByRole('button', { name: 'Send 200 prices for approval' }));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    await screen.findByText('Saved 1 price. They apply now.');
    expect(screen.getByRole('button', { name: 'Publish 5 ticked prices' })).toBeInTheDocument();
    await click('Publish 5 ticked prices');
    await userEvent.click(screen.getByRole('button', { name: 'Send 5 prices for approval' }));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));
    expect(publish.mock.calls[1]![0].map((sent) => sent.target)).toEqual(many.slice(200).map((one) => one.target));
  });

  it('says how many prices go up and how many go down, and how many waiting requests are replaced', async () => {
    show(
      [
        reviewRow({ productName: 'Up one' }),
        reviewRow({ productName: 'Up two' }),
        reviewRow({ productName: 'Down', calculated: priced(110000) }),
        reviewRow({ productName: 'Asked', waitingRequest: true, selected: false }),
      ],
    );
    await userEvent.click(within(screen.getByRole('row', { name: /Asked/ })).getByRole('checkbox'));
    await click('Publish 4 ticked prices');
    const check = within(screen.getByRole('region', { name: 'Check before publishing' }));
    expect(check.getByText('3 prices go up and 1 price goes down.')).toBeInTheDocument();
    expect(check.getByText('1 waiting request will be replaced.')).toBeInTheDocument();
  });

  it('does not tick a row with a waiting request by itself', () => {
    show([reviewRow({ productName: 'Asked', waitingRequest: true, selected: false })]);
    expect(row(/Asked/).getByRole('checkbox')).not.toBeChecked();
  });

  it('shows what was done and each price left out with its reason, and announces it', async () => {
    const publish = action({
      status: 'done',
      mode: 'applied',
      done: 1,
      skipped: [{ name: 'Kada, Size 12', message: 'This price changed while you were looking. Review it again.' }],
      message: 'Saved 1 price. They apply now. 1 was left as it was.',
    });
    show([reviewRow(), reviewRow({ productName: 'Other' })], { action: publish });
    await click('Publish 2 ticked prices');
    await click('Publish 2 prices');
    const result = await screen.findByText('Saved 1 price. They apply now. 1 was left as it was.');
    expect(result.closest('[role="status"]')).not.toBeNull();
    expect(screen.getByRole('listitem')).toHaveTextContent('This price changed while you were looking. Review it again.');
    expect(screen.queryByRole('region', { name: 'Check before publishing' })).not.toBeInTheDocument();
  });

  it('shows a refusal as an alert, with the way to reload', async () => {
    show([reviewRow()], { action: action({ status: 'error', message: 'Some details are missing. Reload the page and try again.', reload: true }) });
    await click('Publish 1 ticked price');
    await click('Publish 1 price');
    expect(await screen.findByRole('alert')).toHaveTextContent('Some details are missing.');
    expect(screen.getByRole('button', { name: 'Reload this page' })).toBeInTheDocument();
  });

  it('cannot publish twice while one is on its way', async () => {
    let finish: (state: PublishState) => void = () => undefined;
    const publish = vi.fn(() => new Promise<PublishState>((resolve) => (finish = resolve)));
    show([reviewRow()], { action: publish });
    await click('Publish 1 ticked price');
    const confirm = screen.getByRole('button', { name: 'Publish 1 price' });
    await userEvent.click(confirm);
    await userEvent.click(confirm);
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status')).toHaveTextContent('Publishing…');
    // The button cannot start another while this one is on its way.
    const again = screen.getByRole('button', { name: 'Publish 1 ticked price' });
    expect(again).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(again);
    expect(screen.queryByRole('region', { name: 'Check before publishing' })).not.toBeInTheDocument();
    finish(done);
    await screen.findByText('Saved 1 price. They apply now.');
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('keeps the answer on screen when the last out-of-date price has been published', async () => {
    const only = reviewRow();
    const { view } = show([only]);
    await click('Publish 1 ticked price');
    await click('Publish 1 price');
    await screen.findByText('Saved 1 price. They apply now.');
    // The page is read again and nothing is left to review.
    view.rerender(<ReviewTable rows={[]} action={action()} shopCategories={shop} silverCategories={silver} gstOn={false} mode="apply" />);
    expect(screen.getByText('Saved 1 price. They apply now.')).toBeInTheDocument();
    expect(screen.getByText('Every price is up to date.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Publish/ })).not.toBeInTheDocument();
  });

  it('keeps ticks for rows that stay, and drops the ones that are gone', async () => {
    const stay = reviewRow({ productName: 'Stay' });
    const go = reviewRow({ productName: 'Go' });
    const { view } = show([stay, go]);
    await userEvent.click(within(screen.getByRole('row', { name: /Stay/ })).getByRole('checkbox'));
    view.rerender(
      <ReviewTable rows={[stay]} action={action()} shopCategories={shop} silverCategories={silver} gstOn={false} mode="apply" />,
    );
    expect(screen.getByRole('button', { name: 'Publish 0 ticked prices' })).toBeInTheDocument();
  });
});
