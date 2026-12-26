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
type Skipped = { id: string; name: string; message: string; gone?: boolean };
/** Price ids "p{from}" to "p{to}". */
const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, at) => `p${from + at}`);
const done = (remaining = 0, skipped: Skipped[] = [], decided: string[] = [], newer = 0): BatchStepState => ({
  status: 'done',
  done: decided.length,
  decided,
  remaining,
  newer,
  skipped,
});
/** Decides every price it is sent. */
const step = () =>
  vi.fn<Step>().mockImplementation((data) => Promise.resolve(done(0, [], (data.getAll('id') as string[]).filter((id) => id !== 'rate'))));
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
const idsSent = (whole: ReturnType<typeof step>) => whole.mock.calls.map(([data]) => data.getAll('id'));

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
    expect(sent(whole)).toMatchObject([{ batchId: 'b1', decision: 'approve', note: '' }]);
    expect(idsSent(whole)).toEqual([['rate', ...span(1, 38)]]);
  });

  it('goes in steps of 200 with a token each, the progress line, and skipped rows merged and shown', async () => {
    const gone = { id: 'p3', name: 'Ring 3, One size', message: 'The price has changed.' };
    let release: (state: BatchStepState) => void = () => {};
    const whole = step()
      .mockResolvedValueOnce(done(238, [gone], span(4, 203)))
      .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
      // A further step with `remaining: 0` ends it.
      .mockResolvedValueOnce(done(0, [gone], span(404, 438)));
    show(batch(438), whole);
    await click('Approve all 438');
    expect(sheet().getByText('438 prices go in 3 batches of 200 at most.')).toBeInTheDocument();
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 438' }));
    // Still on the second step.
    expect(sheet().getByRole('button', { name: 'Approving 400 of 438…' })).toBeDisabled();
    release(done(38, [gone], [...span(1, 2), ...span(204, 403)]));
    expect(await screen.findByText('Approved 437 prices. 1 was left out and still waits.')).toBeInTheDocument();
    expect(screen.getAllByText('The price has changed.')).toHaveLength(1);
    expect(new Set(sent(whole).map((data) => data.token)).size).toBe(3);
    // The same list every time.
    expect(new Set(idsSent(whole).map((ids) => JSON.stringify(ids))).size).toBe(1);
  });

  it('retries only the step that had no answer, with its own token', async () => {
    const whole = step()
      .mockResolvedValueOnce(done(38, [], span(1, 200)))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(done(0, [], span(201, 238)));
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
    expect(sent(whole)).toMatchObject([{ batchId: 'b1', decision: 'reject', note: 'Too high' }]);
  });

  it('warns on the card and in the confirm when the rate was changed since', async () => {
    show([{ ...rate, stale: true }, price(1)]);
    await click('Approve it');
    expect(screen.getAllByText(/changed after this was sent/)).toHaveLength(2);
  });

  it('says what the server decided, names what had gone, and that newer changes wait', async () => {
    const gone = { id: 'p1', name: 'Ring 1, One size', message: 'It was replaced.', gone: true };
    const whole = step().mockResolvedValue(done(0, [gone], ['p2'], 2));
    show(batch(3), whole);
    await click('Approve all 3');
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 3' }));
    expect(
      await screen.findByText('Approved 1 price. 2 were no longer waiting. 2 newer changes arrived after this list and still wait.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Ring 3, One size:')).toBeInTheDocument();
    expect(screen.getByText('It was replaced.')).toBeInTheDocument();
  });

  it('forgets that a price was left out once it is decided', async () => {
    const out = { id: 'p1', name: 'Ring 1, One size', message: 'Changed.' };
    const whole = step()
      .mockResolvedValueOnce(done(38, [out], span(2, 201)))
      .mockResolvedValueOnce(done(0, [], ['p1', ...span(202, 238)]));
    show(batch(238), whole);
    await click('Approve all 238');
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 238' }));
    expect(await screen.findByText('Approved 238 prices.')).toBeInTheDocument();
    expect(screen.queryByText('Changed.')).not.toBeInTheDocument();
  });

  it('says how many were approved when a later step is refused', async () => {
    const whole = step()
      .mockResolvedValueOnce(done(38, [], span(1, 200)))
      .mockResolvedValueOnce({ status: 'error', message: 'Nothing was approved. Reject them and ask again.' });
    show(batch(238), whole);
    await click('Approve all 238');
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 238' }));
    expect(await sheet().findByRole('alert')).toHaveTextContent('Approved 200 prices. The rest were not approved. Reject them and ask again.');
    expect(sheet().getByRole('alert')).not.toHaveTextContent('Nothing was approved');
  });

  it('shows progress while sending back more than 200', async () => {
    const whole = step()
      .mockResolvedValueOnce(done(38, [], span(1, 200)))
      .mockImplementationOnce(() => new Promise(() => {}));
    show(batch(238), whole);
    await click('Send back');
    await userEvent.click(sheet().getByRole('button', { name: 'Send back' }));
    expect(await sheet().findByRole('button', { name: 'Sending back 238 of 238…' })).toBeDisabled();
  });

  it('says in the confirm how many waiting pieces go on sale', async () => {
    show([{ ...price(1), waitingPieces: 2 }, { ...price(2), waitingPieces: 3 }, { ...price(3), waitingPieces: 9, stale: true }]);
    await click('Approve all 2');
    expect(sheet().getByText('Approving also puts 5 waiting pieces on sale at these prices.')).toBeInTheDocument();
  });

  it('does not count prices that are out of date or unreadable', async () => {
    show([price(1), price(2), { ...price(3, 100_00, 900_00), stale: true }, { ...price(4), amounts: undefined, unreadable: true }]);
    expect(screen.getByRole('heading', { level: 3, name: 'Ravi: 2 prices, 6% more' })).toBeInTheDocument();
    expect(screen.getByText('2 are out of date and will be left out.')).toBeInTheDocument();
    expect(screen.queryByText(/Big change/)).not.toBeInTheDocument();
    await click('Approve all 2');
    expect(screen.getByRole('dialog', { name: 'Approve 2 prices?' })).toBeInTheDocument();
    expect(sheet().getByText('2 are out of date and will be left out.')).toBeInTheDocument();
  });

  it('offers only Send back when every price is out of date', () => {
    show([{ ...price(1), stale: true }]);
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send back' })).toBeInTheDocument();
    expect(screen.getByText('1 is out of date and will be left out.')).toBeInTheDocument();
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

  it('sends to approve only the prices it counted, and every one to send back', async () => {
    const requests = [rate, price(1), { ...price(2), stale: true }, price(3)];
    // The server counts what still waits outside the list as newer.
    const whole = step().mockResolvedValue(done(0, [], ['p1'], 1));
    show(requests, whole);
    await click('Approve all 2');
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 2' }));
    expect(
      await screen.findByText('Approved 1 price. 1 was left out and still waits. 1 was no longer waiting.'),
    ).toBeInTheDocument();
    expect(idsSent(whole)).toEqual([['rate', 'p1', 'p3']]);
    expect(screen.getByText('Ring 2, One size:')).toBeInTheDocument();
    cleanup();
    const back = step();
    show(requests, back);
    await click('Send back');
    await userEvent.click(sheet().getByRole('button', { name: 'Send back' }));
    await screen.findByText('Sent back. Nothing changed for customers.');
    expect(idsSent(back)).toEqual([['rate', 'p1', 'p2', 'p3']]);
  });

  it('says a batch is too large for one go, approves the first of it and says the rest wait', async () => {
    const whole = step().mockImplementation((data) =>
      Promise.resolve(done(0, [], (data.getAll('id') as string[]).filter((id) => id !== 'rate'), 2)),
    );
    show(batch(5001), whole);
    expect(screen.getByText('Too large to decide in one go: only the first 4999 are taken, and the rest still wait.')).toBeInTheDocument();
    await click('Approve first 4999');
    expect(sheet().getByText('Too large to decide in one go: only the first 4999 are taken, and the rest still wait.')).toBeInTheDocument();
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 4999' }));
    expect(
      await screen.findByText('Approved 4999 prices. 2 more still wait: the batch was too large to decide in one go.'),
    ).toBeInTheDocument();
    expect(idsSent(whole)[0]).toEqual(['rate', ...span(1, 4999)]);
  }, 30_000);

  it('says the new rate was saved when no price could be approved', async () => {
    const out = { id: 'p1', name: 'Ring 1, One size', message: 'Changed.' };
    show(batch(1), step().mockResolvedValue(done(0, [out])));
    await click('Approve it');
    await userEvent.click(sheet().getByRole('button', { name: 'Approve 1' }));
    expect(
      await screen.findByText('The new rate was saved. No price was approved. 1 was left out and still waits.'),
    ).toBeInTheDocument();
  });
});

describe('a batch overtaken by a newer request for the same rate', () => {
  const WAIT = 'A newer request asks for the same silver rate. Approve that one first; then these can be approved.';

  it('says to approve the newer one first, and offers no approval here', async () => {
    const waiting = prices(2).map((one) => ({ ...one, stale: true, overtaken: true }));
    show(waiting);
    expect(screen.getByRole('heading', { level: 3, name: 'Ravi: 2 prices' })).toBeInTheDocument();
    expect(screen.getByText(WAIT)).toBeInTheDocument();
    expect(screen.queryByText(/out of date/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
    await click('Look at each');
    expect(screen.getAllByText('A newer request asks for the same silver rate. Approve that one first; then this can be approved.')).toHaveLength(2);
    expect(screen.queryByText(/ask for the change again/)).not.toBeInTheDocument();
  });
});
