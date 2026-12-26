import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { priced, reviewRow, saved, unpriced } from '../../../components/admin/prices/fixtures';
import type { PriceDesk, SilverRate } from '../desk';
import { RateChange } from './rate-change';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('../../../app/admin/(signed-in)/prices/actions', () => ({}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
let online = true;
beforeEach(() => {
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  sessionStorage.clear();
  window.history.replaceState(null, '', '/admin/prices');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Sent = { token: string; rows: unknown[]; batchId?: string };
const silver: SilverRate = { id: 'silver-925', name: '92.5% plain', ratePaisePerGram: 8600, version: 4, active: true, updatedAt: new Date('2026-12-02') };
const rowsOf = (count: number) => Array.from({ length: count }, (_, at) => reviewRow({ productName: `Kada ${at}`, target: { type: 'size', id: `s${at}` } }));
const listed = (rows: ReturnType<typeof rowsOf>) => ({ ok: true as const, rows, gst: { enabled: false, rateBasisPoints: 300 } });
const published = (done: number, skipped: unknown[] = []) => ({ ok: true, mode: 'applied', done, skipped });

function fakeDesk(over: Record<string, unknown> = {}, role: PriceDesk['role'] = 'owner') {
  return {
    space: 'real',
    role,
    person: 'u1',
    silverRates: vi.fn().mockResolvedValue(({ ok: true, categories: [silver] })),
    review: vi.fn().mockResolvedValue(listed([])),
    saveRates: vi.fn().mockResolvedValue(({ ok: true, saved: 1 })),
    publish: vi.fn((input: { rows: unknown[] }) => Promise.resolve(published(input.rows.length))),
    why: vi.fn(),
    ...over,
  } as unknown as PriceDesk & Record<'silverRates' | 'review' | 'saveRates' | 'publish', ReturnType<typeof vi.fn>>;
}
const show = (desk: PriceDesk) => render(<RateChange desk={desk} lookId="chandni" shopCategories={[]} />);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const findButton = (name: string | RegExp) => screen.findByRole('button', { name });
const tickOf = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: `Tick ${name}, Size 12` });

describe('step 1, the rate', () => {
  it('has the three steps and says what a typed rate changes, warning over 15%', async () => {
    const user = userEvent.setup();
    show(fakeDesk());
    const box = await screen.findByLabelText('New rate for 92.5% plain, ₹ per gram');
    const steps = within(screen.getByRole('navigation', { name: 'Steps' })).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual(['1 Rate', '2 Check', '3 Publish']);
    await user.type(box, '92');
    expect(screen.getByText('+₹6, 7% more')).toBeInTheDocument();
    expect(screen.queryByText('Big change. Check it.')).not.toBeInTheDocument();
    await user.clear(box);
    await user.type(box, '100');
    expect(screen.getByText('Big change. Check it.')).toBeInTheDocument();
  });

  it('saves the Owner’s rate, then reads the prices', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk();
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(2)));
    await user.click(button('Next: check prices'));
    expect(await screen.findByText('Rate saved. No price has changed yet.')).toBeInTheDocument();
    expect(desk.saveRates).toHaveBeenCalledWith({
      token: expect.stringMatching(UUID) as string,
      rates: [{ silverCategoryId: 'silver-925', expectedVersion: 4, ratePaisePerGram: 9200 }],
    });
    expect(tickOf('Kada 0')).toBeChecked();
  });

  it('offers Use or Keep on a rate clash, but not when only the category changed', async () => {
    const user = userEvent.setup();
    const clash = { silverCategoryId: 'silver-925', name: '92.5% plain', ratePaisePerGram: 9000, by: 'Asha', at: new Date(), rateChanged: true };
    const stale = { ok: false, reason: 'stale', message: 'The rate changed.', clashes: [clash] };
    const desk = fakeDesk({ saveRates: vi.fn().mockResolvedValueOnce(stale).mockResolvedValue({ ...stale, clashes: [{ ...clash, rateChanged: false }] }) });
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    await user.click(button('Next: check prices'));
    expect(await findButton('Use ₹90')).toBeInTheDocument();
    await user.click(button('Keep my ₹92'));
    await user.click(await findButton('Next: check prices'));
    expect(await screen.findByText('92.5% plain was changed. Look again.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Use ₹|^Keep my ₹/ })).not.toBeInTheDocument();
  });

  it('needs a connection', async () => {
    online = false;
    show(fakeDesk());
    await userEvent.setup().type(await screen.findByLabelText(/New rate for/), '92');
    expect(button('Next: check prices')).toBeDisabled();
    expect(screen.getByText('Needs a connection')).toBeInTheDocument();
  });
});

describe('step 2, the check', () => {
  it('opens there when prices are out of date; typed, waiting and can’t-work-out rows start unticked', async () => {
    const rows = [
      reviewRow({ productName: 'Plain' }),
      reviewRow({ productName: 'Hand', handSet: true, now: saved(50000), kept: priced(51500, 50000), calculated: priced(70000) }),
      reviewRow({ productName: 'Wait', waitingRequest: true }),
      reviewRow({ productName: 'Cant', calculated: unpriced('No weight.'), selected: false }),
    ];
    show(fakeDesk({ review: vi.fn().mockResolvedValue(listed(rows)) }));
    expect(await screen.findByText('1 price no longer matches your settings.')).toBeInTheDocument();
    expect(tickOf('Plain')).toBeChecked();
    expect(tickOf('Hand')).not.toBeChecked();
    expect(tickOf('Wait')).not.toBeChecked();
    expect(tickOf('Cant')).toBeDisabled();
    expect(screen.getByText('No weight. The price stays ₹1,200.')).toBeInTheDocument();
  });

  it('applies rounding and GST again to a ticked Keep my price', async () => {
    const user = userEvent.setup();
    const rows = [reviewRow(), reviewRow({ productName: 'Hand', handSet: true, now: saved(50000), kept: priced(51500, 50000), calculated: priced(70000) })];
    const desk = fakeDesk({ review: vi.fn().mockResolvedValue(listed(rows)) });
    show(desk);
    await screen.findByText(/no longer match/);
    await user.click(tickOf('Hand'));
    expect(screen.getByRole('button', { name: 'Keep my price' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(button('Next: publish'));
    await user.click(button('Publish 2 prices'));
    await waitFor(() => expect(desk.publish).toHaveBeenCalled());
    expect((desk.publish.mock.calls[0]![0] as Sent).rows[1]).toMatchObject({ expectedFinalPaise: 51500, typedPricePaise: 50000 });
  });
});

describe('what step 2 shows', () => {
  it('names what the customer pays when GST is on', async () => {
    const rows = [reviewRow({ now: saved(123600, { beforeGstPaise: 120000 }), calculated: priced(136000, 132039) })];
    show(fakeDesk({ review: vi.fn().mockResolvedValue(({ ok: true, rows, gst: { enabled: true, rateBasisPoints: 300 } })) }));
    expect(await screen.findByText('Customer pays ₹1,236')).toBeInTheDocument();
    expect(screen.getByText('Customer pays ₹1,360')).toBeInTheDocument();
  });

  it('says plainly when the review cannot be read, and tries again', async () => {
    const desk = fakeDesk({ review: vi.fn().mockResolvedValueOnce({ ok: false, reason: 'unavailable', message: 'Gone.' }).mockResolvedValue(listed([])) });
    show(desk);
    expect(await screen.findByRole('alert')).toHaveTextContent('Gone.');
    await userEvent.setup().click(button('Try again'));
    expect(await screen.findByLabelText(/New rate for/)).toBeInTheDocument();
  });
});

describe('step 3, publish', () => {
  async function opened(desk: ReturnType<typeof fakeDesk>, user: ReturnType<typeof userEvent.setup>, next = 'Next: publish') {
    show(desk);
    await user.click(await findButton(next));
  }

  it('sends 238 rows as 200 then 38, saying how far it is', async () => {
    const user = userEvent.setup();
    let answer: (value: unknown) => void = () => {};
    const desk = fakeDesk({
      review: vi.fn().mockResolvedValue(listed(rowsOf(238))),
      publish: vi.fn().mockResolvedValueOnce(published(200)).mockReturnValueOnce(new Promise((done) => (answer = done))),
    });
    await opened(desk, user);
    await user.click(button('Publish 238 prices'));
    expect(await findButton('Publishing 200 of 238…')).toBeDisabled();
    answer(published(38));
    expect(await screen.findByText('Published 238 prices')).toBeInTheDocument();
    const sent = desk.publish.mock.calls.map(([input]) => input as { token: string; rows: unknown[] });
    expect(sent.map(({ rows }) => rows.length)).toEqual([200, 38]);
    expect(sent[0]!.token).not.toBe(sent[1]!.token);
  }, 30000);

  it('keeps the unsent rows and retries the failed chunk with its token', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({
      review: vi.fn().mockResolvedValue(listed(rowsOf(238))),
      publish: vi.fn().mockResolvedValueOnce(published(200)).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(published(38)),
    });
    await opened(desk, user);
    await user.click(button('Publish 238 prices'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Published 200. 38 were not sent.');
    expect(tickOf('Kada 237')).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Tick Kada 0, Size 12' })).not.toBeInTheDocument();
    await user.click(button('Publish 38 prices'));
    expect(await screen.findByText('Published 238 prices')).toBeInTheDocument();
    const sent = desk.publish.mock.calls.map(([input]) => input as { token: string; rows: unknown[] });
    expect(sent).toHaveLength(3);
    expect(sent[2]).toEqual(sent[1]);
  }, 30000);

  it('uses the same token when the sheet is closed and opened again on the same rows', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({ review: vi.fn().mockResolvedValue(listed(rowsOf(1))), publish: vi.fn().mockRejectedValue(new Error('lost')) });
    await opened(desk, user);
    await user.click(button('Publish 1 price'));
    await screen.findByRole('alert');
    await user.click(button('Go back'));
    await user.click(await findButton('Next: publish'));
    await user.click(button('Publish 1 price'));
    await waitFor(() => expect(desk.publish).toHaveBeenCalledTimes(2));
    expect(desk.publish.mock.calls[1]![0]).toEqual(desk.publish.mock.calls[0]![0]);
  });

  it('names the skipped rows, with Show', async () => {
    const user = userEvent.setup();
    const rows = rowsOf(2);
    const desk = fakeDesk({
      review: vi.fn().mockResolvedValue(listed(rows)),
      publish: vi.fn().mockResolvedValue(published(1, [{ target: rows[1]!.target, name: 'Kada 1, Size 12', message: 'It changed.' }])),
    });
    await opened(desk, user);
    await user.click(button('Publish 2 prices'));
    expect(await screen.findByText('Published 1. 1 was left out. Check it.')).toBeInTheDocument();
    expect(screen.getByText('Kada 1, Size 12: It changed.')).toBeInTheDocument();
    await user.click(button('Show'));
    expect(screen.getByRole('button', { name: /^Changed meanwhile/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('checkbox', { name: 'Tick Kada 0, Size 12' })).not.toBeInTheDocument();
  });
});

describe('a Manager', () => {
  const proposing = async (desk: ReturnType<typeof fakeDesk>, user: ReturnType<typeof userEvent.setup>, rows: number) => {
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(rows)));
    await user.click(button('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
  };
  const rate = { silverCategoryId: 'silver-925', expectedVersion: 4, ratePaisePerGram: 9200 };

  it('saves no rate, is warned, sends with one batch, and never sees Publish', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({}, 'manager');
    await proposing(desk, user, 201);
    expect(desk.saveRates).not.toHaveBeenCalled();
    expect(desk.review).toHaveBeenLastCalledWith({ proposed: [rate] });
    expect(screen.getByText('A rate change already waiting for 92.5% plain is replaced by this one.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Publish/);
    await user.click(button('Send 201 for approval'));
    expect(await screen.findByText('Sent 201 for approval')).toBeInTheDocument();
    const [first, second] = desk.publish.mock.calls.map(([input]) => input as Sent);
    expect(first).toMatchObject({ proposed: [rate], batchId: expect.stringMatching(UUID) as string });
    expect(second).toMatchObject({ proposed: [rate], batchId: first!.batchId });
  }, 30000);

  it('drops the proposed rate when it is typed again', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({}, 'manager');
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(1)));
    await user.click(button('Next: check prices'));
    await user.click(await findButton('1 Rate'));
    await user.type(screen.getByLabelText(/New rate for/), '{Backspace}');
    await waitFor(() => expect(desk.review).toHaveBeenLastCalledWith(undefined));
  });

  it('is told the new rate is saved when the Owner approves it between chunks', async () => {
    const user = userEvent.setup();
    const clash = { silverCategoryId: 'silver-925', name: '92.5% plain', ratePaisePerGram: 9200, by: 'Asha', at: new Date(), rateChanged: true };
    const desk = fakeDesk(
      { publish: vi.fn().mockResolvedValueOnce(published(200)).mockResolvedValueOnce({ ok: false, reason: 'stale', message: 'x', clashes: [clash] }) },
      'manager',
    );
    await proposing(desk, user, 201);
    await user.click(button('Send 201 for approval'));
    expect(await screen.findByText('Sent 200. The new rate is now saved. Review the rest and send them again.')).toBeInTheDocument();
    await waitFor(() => expect(desk.review).toHaveBeenLastCalledWith(undefined));
  }, 30000);
});

describe('kept work and leaving', () => {
  const link = () => {
    const anchor = document.createElement('a');
    anchor.href = '/admin/products';
    anchor.textContent = 'Elsewhere';
    document.body.append(anchor);
    return anchor;
  };

  it('asks before leaving with ticks changed', async () => {
    const user = userEvent.setup();
    show(fakeDesk({ review: vi.fn().mockResolvedValue(listed(rowsOf(3))) }));
    await screen.findByText(/no longer match/);
    await user.click(tickOf('Kada 0'));
    const anchor = link();
    await user.click(anchor);
    expect(screen.getByRole('dialog', { name: '2 prices not published.' })).toBeInTheDocument();
    anchor.remove();
  });

  it('comes back for the same person only', async () => {
    const user = userEvent.setup();
    const desk = () => fakeDesk({ review: vi.fn().mockResolvedValue(listed(rowsOf(2))) });
    show(desk());
    await screen.findByText(/no longer match/);
    await user.click(tickOf('Kada 0'));
    cleanup();
    show(desk());
    await screen.findByText(/no longer match/);
    expect(tickOf('Kada 0')).not.toBeChecked();
    cleanup();
    show({ ...desk(), person: 'u2' });
    await screen.findByText(/no longer match/);
    expect(tickOf('Kada 0')).toBeChecked();
    expect(sessionStorage.length).toBe(0);
  });
});
