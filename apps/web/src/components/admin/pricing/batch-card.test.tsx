import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BatchStepState, DecisionState } from '../form-state';
import { ApprovalList, type ApprovalView } from './approval-list';

vi.mock('../navigate', () => ({ reloadPage: vi.fn() }));

const common = { requestedBy: 'Ravi', when: '27 Nov 2026, 3:00 pm', stale: false, nameTaken: false, isNew: false, batchId: 'b1' };
const rate: ApprovalView = {
  ...common,
  id: 'rate',
  kind: 'silver_category',
  name: '92.5% plain',
  rate: { before: 8600, after: 9200 },
  rows: [{ label: 'Silver rate per gram', before: '₹86', after: '₹92', change: 'Changed' }],
};
const price = (at: number, before = 100_00, after = 106_00): ApprovalView => ({
  ...common,
  id: `p${at}`,
  kind: 'size_price',
  name: `Ring ${at}`,
  target: 'One size',
  amounts: { before, after },
  rows: [{ label: 'Price', before: '₹100', after: '₹106', change: 'Changed' }],
});
const prices = (count: number) => Array.from({ length: count }, (_, at) => price(at + 1));
const batch = (count = 38) => [rate, ...prices(count)];

type Step = (data: FormData) => Promise<BatchStepState>;
const done = (remaining = 0, skipped: { id: string; name: string; message: string }[] = [], count = 1): BatchStepState => ({
  status: 'done',
  message: '',
  done: count,
  remaining,
  skipped,
});
const step = () => vi.fn<Step>().mockResolvedValue(done());
const single = () => vi.fn<(data: FormData) => Promise<DecisionState>>().mockResolvedValue({ status: 'success', requestId: 'p1', message: 'Approved.' });
const together = () => vi.fn().mockResolvedValue({ status: 'done', done: 0, skipped: [], message: '' });
const show = (requests: ApprovalView[], whole = step(), canDecide = true) => {
  const action = single();
  const view = render(
    <ApprovalList requests={requests} canDecide={canDecide} action={action} batchAction={together()} wholeBatchAction={whole} />,
  );
  return { view, whole, action };
};
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const sheet = () => within(screen.getByRole('dialog'));
const sent = (whole: ReturnType<typeof step>) => whole.mock.calls.map(([data]) => Object.fromEntries(data));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('a batch waiting for approval', () => {
  it('is one card with who, how many, how much and the rate', () => {
    show(batch());
    expect(screen.getByRole('heading', { level: 3, name: 'Ravi: 38 prices, 6% more' })).toBeInTheDocument();
    expect(screen.getByText('92.5% plain: ₹86 → ₹92')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve all 38' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Look at each' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Send back' })).toBeInTheDocument();
    // Not offered one by one, nor for ticking.
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve the change/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Big change/)).not.toBeInTheDocument();
  });

  it('says less, and marks a big change', () => {
    show([price(1, 100_00, 50_00), price(2)]);
    expect(screen.getByRole('heading', { level: 3, name: 'Ravi: 2 prices, 22% less' })).toBeInTheDocument();
    expect(screen.getByText('Big change. Check it.')).toBeInTheDocument();
  });

  it('asks before approving, and approves only on that tap', async () => {
    const { whole } = show(batch());
    await click('Approve all 38');
    expect(screen.getByRole('dialog', { name: 'Approve 38 prices and the rate ₹92 for 92.5% plain?' })).toBeInTheDocument();
    expect(sheet().getByText('Customers see them at once.')).toBeInTheDocument();
    expect(whole).not.toHaveBeenCalled();
    await userEvent.click(sheet().getByRole('button', { name: 'Go back' }));
    expect(whole).not.toHaveBeenCalled();
    await click('Approve all 38');
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 38' }));
    expect((await screen.findByText('Approved 38 prices.')).parentElement).toHaveFocus();
    expect(sent(whole)).toEqual([{ batchId: 'b1', decision: 'approve', note: '', token: expect.any(String) as string }]);
  });

  it('goes in steps of 200 with a token each, the progress line, and skipped rows merged and shown', async () => {
    const gone = { id: 'p3', name: 'Ring 3, One size', message: 'The price has changed.' };
    let release: (state: BatchStepState) => void = () => {};
    const whole = step()
      .mockResolvedValueOnce(done(238, [gone], 200))
      .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
      // A further step with `remaining: 0` ends it.
      .mockResolvedValueOnce(done(0, [gone], 0));
    show(batch(438), whole);
    await click('Approve all 438');
    expect(sheet().getByText('438 prices go in 3 batches of 200 at most.')).toBeInTheDocument();
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 438' }));
    // Still on the second step.
    expect(sheet().getByRole('button', { name: 'Approving 400 of 438…' })).toBeDisabled();
    release(done(38, [gone], 200));
    expect(await screen.findByText('Approved 437 prices. 1 was left out and still waits.')).toBeInTheDocument();
    expect(screen.getAllByText('The price has changed.')).toHaveLength(1);
    expect(new Set(sent(whole).map((data) => data.token)).size).toBe(3);
  });

  it('retries only the step that had no answer, with its own token', async () => {
    const whole = step()
      .mockResolvedValueOnce(done(38, [], 200))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(done(0, [], 38));
    show(batch(238), whole);
    await click('Approve all 238');
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 238' }));
    expect(await sheet().findByRole('alert')).toHaveTextContent('No answer came');
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 238' }));
    expect(await screen.findByText('Approved 238 prices.')).toBeInTheDocument();
    const tokens = sent(whole).map((data) => data.token);
    expect(tokens[2]).toBe(tokens[1]);
    expect(tokens[1]).not.toBe(tokens[0]);
  });

  it('keeps the answer and what was left when the card has gone', async () => {
    const whole = step().mockResolvedValue({ status: 'error', message: 'Nothing was approved. Reject them and ask again.' });
    const { view, action } = show(batch(), whole);
    await click('Approve all 38');
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 38' }));
    expect(await sheet().findByRole('alert')).toHaveTextContent('Nothing was approved.');
    view.rerender(<ApprovalList requests={[]} canDecide action={action} wholeBatchAction={whole} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('sends the whole batch back with a note, after a confirm', async () => {
    const { whole } = show(batch());
    await click('Send back');
    expect(screen.getByRole('dialog', { name: 'Send 38 prices back?' })).toBeInTheDocument();
    await userEvent.type(sheet().getByLabelText(/Note/), 'Too high');
    await userEvent.click(sheet().getByRole('button', { name: 'Send back' }));
    expect(await screen.findByText('Sent back. Nothing changed for customers.')).toBeInTheDocument();
    expect(sent(whole)).toEqual([{ batchId: 'b1', decision: 'reject', note: 'Too high', token: expect.any(String) as string }]);
  });

  it('warns on the card and in the confirm when the rate was changed since', async () => {
    show([{ ...rate, stale: true }, price(1)]);
    await click('Approve it');
    expect(screen.getAllByText(/changed after this was sent/)).toHaveLength(2);
  });

  it('lets a price with a waiting rate be rejected alone, not approved; the rate neither', async () => {
    const { action } = show(batch(2));
    await click('Look at each');
    expect(screen.getByRole('button', { name: 'Look at each' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve the change/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject the change to 92.5% plain' })).not.toBeInTheDocument();
    expect(screen.getAllByText('It uses the new silver rate, so it is approved with its batch.')).toHaveLength(2);
    await click('Reject the change to Ring 1, One size');
    expect(Object.fromEntries(action.mock.calls[0]![0])).toMatchObject({ requestId: 'p1', decision: 'reject' });
  });

  it('lets a price be approved alone when no rate waits', async () => {
    const { action } = show(prices(2));
    await click('Look at each');
    await click('Approve the change to Ring 1, One size');
    expect(Object.fromEntries(action.mock.calls[0]![0])).toMatchObject({ requestId: 'p1', decision: 'approve' });
  });

  it('shows a Manager the card with nothing to decide', async () => {
    show(batch(2), step(), false);
    expect(screen.getByRole('heading', { level: 3, name: 'Ravi: 2 prices, 6% more' })).toBeInTheDocument();
    expect(screen.getByText('Waiting for the Owner.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve|Send back/ })).not.toBeInTheDocument();
    await click('Look at each');
    expect(screen.queryByRole('button', { name: /Approve|Reject/ })).not.toBeInTheDocument();
  });
});
