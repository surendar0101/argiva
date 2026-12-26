import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PricesScreen } from '../screen';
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
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Published 200. No answer came for the rest, so some of the 38 may have gone through. Try again; nothing is sent twice.',
    );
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
    expect(screen.getByText('Any rate change already waiting for 92.5% plain is replaced by this one.')).toBeInTheDocument();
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

  it('goes where the screen says on Back from a tab with nothing behind it', async () => {
    const user = userEvent.setup();
    const home = vi.fn();
    const desk = fakeDesk({ review: vi.fn().mockResolvedValue(listed(rowsOf(3))) });
    render(<PricesScreen desk={desk} content={{ part: 'rate', shopCategories: [], lookId: 'chandni' }} fallback={home} />);
    await screen.findByText(/no longer match/);
    await user.click(tickOf('Kada 0'));
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(2);
    // Back off the guard's extra step.
    act(() => {
      window.history.replaceState(null, '');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await user.click(button('Leave without publishing'));
    expect(home).toHaveBeenCalledOnce();
  });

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

describe('review findings', () => {
  type User = ReturnType<typeof userEvent.setup>;
  const clash = { silverCategoryId: 'silver-925', name: '92.5% plain', ratePaisePerGram: 9000, by: 'Asha', at: new Date(), rateChanged: true };
  const STRANDED = '200 prices already sent use ₹92 and can’t be approved after a new rate. They are ticked to send again.';
  const calls = (desk: ReturnType<typeof fakeDesk>) => desk.publish.mock.calls.map(([input]) => input as Sent);
  const box = () => screen.getByLabelText(/New rate for/);

  /** A Manager whose first 200 went through and whose last one did not. */
  async function partly(user: User, rows = rowsOf(201), prepare?: () => Promise<void>) {
    const publish = vi
      .fn()
      .mockResolvedValueOnce(published(200))
      .mockRejectedValueOnce(new Error('lost'))
      .mockImplementation((input: { rows: unknown[] }) => Promise.resolve(published(input.rows.length)));
    const desk = fakeDesk({ publish }, 'manager');
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rows));
    await user.click(button('Next: check prices'));
    await findButton('Next: send for approval');
    await prepare?.();
    await user.click(button('Next: send for approval'));
    desk.review.mockResolvedValue(listed(rows.map((row, at) => ({ ...row, waitingRequest: at < 200 }))));
    await user.click(button('Send 201 for approval'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Send the rest before changing the rate.');
    await user.click(button('Go back'));
    await user.click(await findButton('1 Rate'));
    return desk;
  }

  it('ticks the sent prices again when a different rate is proposed, and says so', async () => {
    const user = userEvent.setup();
    const desk = await partly(user);
    await user.type(box(), '{Backspace}5');
    expect(screen.getByText(STRANDED)).toBeInTheDocument();
    await user.click(await findButton('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
    expect(within(screen.getByRole('dialog')).getByText(STRANDED)).toBeInTheDocument();
    await user.click(button('Send 201 for approval'));
    expect(await screen.findByText('Sent 201 for approval')).toBeInTheDocument();
    expect(calls(desk).at(-2)!.batchId).not.toBe(calls(desk)[0]!.batchId);
  }, 60000);

  it('keeps the batch when the same rate is typed again', async () => {
    const user = userEvent.setup();
    const desk = await partly(user);
    await user.type(box(), '{Backspace}2');
    expect(screen.queryByText(STRANDED)).not.toBeInTheDocument();
    await user.click(await findButton('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
    await user.click(button('Send 1 for approval'));
    await screen.findByText('Sent 1 for approval');
    expect(calls(desk).at(-1)!.batchId).toBe(calls(desk)[0]!.batchId);
  }, 60000);

  it('shows no old prices when they cannot be read after the rate is saved', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({ review: vi.fn().mockResolvedValue(listed(rowsOf(2))) });
    show(desk);
    await user.click(await findButton('1 Rate'));
    await user.type(box(), '92');
    desk.review.mockRejectedValue(new Error('gone'));
    await user.click(button('Next: check prices'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the review.');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(button('Try again')).toBeInTheDocument();
  });

  it('shows no prices of a withdrawn rate when the new read fails', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({}, 'manager');
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(2)));
    await user.click(button('Next: check prices'));
    await user.click(await findButton('1 Rate'));
    desk.review.mockRejectedValue(new Error('gone'));
    await user.type(box(), '{Backspace}5');
    await user.click(button('2 Check'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the review.');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('keeps unticks after publishing and leaves skipped rows unticked', async () => {
    const user = userEvent.setup();
    const rows = rowsOf(3);
    const desk = fakeDesk({
      review: vi.fn().mockResolvedValue(listed(rows)),
      publish: vi.fn().mockResolvedValue(published(1, [{ target: rows[1]!.target, name: 'Kada 1, Size 12', message: 'It changed.' }])),
    });
    show(desk);
    await screen.findByText(/no longer match/);
    await user.click(tickOf('Kada 0'));
    await user.click(button('Next: publish'));
    await user.click(button('Publish 2 prices'));
    await screen.findByText(/was left out/);
    await waitFor(() => expect(tickOf('Kada 2')).toBeChecked());
    expect(tickOf('Kada 0')).not.toBeChecked();
    expect(tickOf('Kada 1')).not.toBeChecked();
    // Nothing is left unsent, so leaving asks nothing.
    const anchor = document.createElement('a');
    anchor.href = '/admin/products';
    document.body.append(anchor);
    await user.click(anchor);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    anchor.remove();
  });

  it('keeps unticks when Next is taken again with the same rate', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({}, 'manager');
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(2)));
    await user.click(button('Next: check prices'));
    await findButton('Next: send for approval');
    await user.click(tickOf('Kada 0'));
    await user.click(button('1 Rate'));
    await user.click(button('Next: check prices'));
    await findButton('Next: send for approval');
    expect(tickOf('Kada 0')).not.toBeChecked();
  });

  it('reads again when Show is tapped in a sheet that has tried to send', async () => {
    const user = userEvent.setup();
    const rows = [reviewRow({ calculated: priced(200000) })];
    const desk = fakeDesk({ review: vi.fn().mockResolvedValue(listed(rows)), publish: vi.fn().mockRejectedValue(new Error('lost')) });
    show(desk);
    await user.click(await findButton('Next: publish'));
    await user.click(button('Publish 1 price'));
    await screen.findByRole('alert');
    const reads = desk.review.mock.calls.length;
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Show' }));
    await waitFor(() => expect(desk.review.mock.calls.length).toBe(reads + 1));
  });

  it('closes the sheet when the batch was already decided', async () => {
    const user = userEvent.setup();
    const message = 'These prices were already decided or replaced. Start again.';
    const desk = fakeDesk(
      { review: vi.fn().mockResolvedValue(listed(rowsOf(1))), publish: vi.fn().mockResolvedValue({ ok: false, reason: 'stale', message }) },
      'manager',
    );
    show(desk);
    await user.click(await findButton('Next: send for approval'));
    await user.click(button('Send 1 for approval'));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('names changed rows when kept work comes back into a rate clash', async () => {
    const rows = rowsOf(2);
    sessionStorage.setItem(
      'argiva.rate-change.real',
      JSON.stringify({
        person: 'u1',
        step: 2,
        typed: { 'silver-925': '92' },
        proposed: [{ silverCategoryId: 'silver-925', expectedVersion: 3, ratePaisePerGram: 9200 }],
        ticks: {},
        choices: {},
        batch: null,
        seen: { 'size:s0': 1 },
      }),
    );
    const review = vi.fn().mockResolvedValueOnce({ ok: false, reason: 'stale', message: 'x', clashes: [clash] }).mockResolvedValue(listed(rows));
    show(fakeDesk({ review }, 'manager'));
    expect(await screen.findByText('Changed meanwhile and now unticked: Kada 0, Size 12.')).toBeInTheDocument();
  });

  it('moves focus to the step’s heading when the step changes', async () => {
    const user = userEvent.setup();
    show(fakeDesk({ review: vi.fn().mockResolvedValue(listed(rowsOf(1))) }));
    await user.click(await findButton('1 Rate'));
    expect(screen.getByRole('heading', { name: 'New rate' })).toHaveFocus();
    await user.click(button('2 Check'));
    expect(screen.getByRole('heading', { name: 'Check the prices' })).toHaveFocus();
  });

  const stored = () => JSON.parse(sessionStorage.getItem('argiva.rate-change.real') ?? 'null') as Record<string, unknown> | null;

  it('keeps the sent batch when the sheet is only opened at another rate', async () => {
    const user = userEvent.setup();
    const desk = await partly(user);
    await user.type(box(), '{Backspace}5');
    await user.click(await findButton('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
    await user.click(button('Go back'));
    await user.click(await findButton('1 Rate'));
    await user.type(box(), '{Backspace}2');
    await user.click(await findButton('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
    await user.click(button('Send 1 for approval'));
    await screen.findByText('Sent 1 for approval');
    expect(calls(desk).at(-1)!.batchId).toBe(calls(desk)[0]!.batchId);
  }, 60000);

  it('keeps Use worked-out price for sent rows ticked again at another rate', async () => {
    const user = userEvent.setup();
    const rows = rowsOf(201);
    rows[0] = reviewRow({ productName: 'Kada 0', target: { type: 'size', id: 's0' }, handSet: true, now: saved(50000), kept: priced(51500, 50000), calculated: priced(70000) });
    const desk = await partly(user, rows, async () => {
      await user.click(tickOf('Kada 0'));
      await user.click(button('Use worked-out price'));
    });
    await user.type(box(), '{Backspace}5');
    await user.click(await findButton('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
    await user.click(button('Send 201 for approval'));
    await screen.findByText('Sent 201 for approval');
    const again = calls(desk).at(-2)!.rows[0];
    expect(again).toMatchObject({ target: { id: 's0' }, expectedFinalPaise: 70000 });
    expect(again).not.toHaveProperty('typedPricePaise');
  }, 60000);

  it('says to send the rest first when a reopened sheet fails too', async () => {
    const user = userEvent.setup();
    const desk = await partly(user);
    await user.click(button('2 Check'));
    await user.click(await findButton('Next: send for approval'));
    desk.publish.mockRejectedValueOnce(new Error('lost'));
    await user.click(button('Send 1 for approval'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No answer came, so it may or may not have gone through. Try again; nothing is sent twice. Send the rest before changing the rate.',
    );
  }, 60000);

  it('keeps the later typing and the withdrawn proposal when the read fails, and forgets it on leaving', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({}, 'manager');
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(2)));
    await user.click(button('Next: check prices'));
    await user.click(await findButton('1 Rate'));
    desk.review.mockRejectedValue(new Error('gone'));
    await user.type(box(), '{Backspace}5');
    await screen.findByRole('alert');
    await user.type(box(), '0');
    expect(stored()).toMatchObject({ proposed: [], typed: { 'silver-925': '950' } });
    const anchor = document.createElement('a');
    anchor.href = '/admin/products';
    document.body.append(anchor);
    await user.click(anchor);
    await user.click(button('Leave without sending'));
    expect(stored()).toBeNull();
    anchor.remove();
  });

  it('keeps nothing of a full send when the read after it fails', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({}, 'manager');
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(2)));
    await user.click(button('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
    desk.review.mockRejectedValue(new Error('gone'));
    await user.click(button('Send 2 for approval'));
    await screen.findByRole('alert');
    expect(stored()).toMatchObject({ typed: {}, proposed: [], ticks: {}, choices: {} });
  });

  it('clears the read failure when a new rate’s prices are shown', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({}, 'manager');
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(2)));
    await user.click(button('Next: check prices'));
    await user.click(await findButton('1 Rate'));
    desk.review.mockRejectedValue(new Error('gone'));
    await user.type(box(), '{Backspace}5');
    await screen.findByRole('alert');
    desk.review.mockResolvedValue(listed(rowsOf(2)));
    await user.click(button('Next: check prices'));
    await findButton('Next: send for approval');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the batch of a send with no answer, as it may have arrived', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk({ publish: vi.fn().mockRejectedValue(new Error('lost')) }, 'manager');
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(1)));
    await user.click(button('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
    expect(stored()?.batches).toEqual([]);
    await user.click(button('Send 1 for approval'));
    await screen.findByRole('alert');
    await waitFor(() => expect(stored()?.batches).toMatchObject([{ id: calls(desk)[0]!.batchId }]));
  });
});

describe('a Manager sending more than once', () => {
  const calls = (desk: ReturnType<typeof fakeDesk>) => desk.publish.mock.calls.map(([input]) => input as Sent);
  const box = () => screen.getByLabelText(/New rate for/);
  const STRANDED = '2 prices already sent use ₹92 and can’t be approved after a new rate. They are ticked to send again.';
  type User = ReturnType<typeof userEvent.setup>;

  /** A desk whose silver type says which rate is waiting for it: after a send, the one sent. */
  function waitingDesk(start: number | null = null) {
    const state = { waiting: start };
    const desk = fakeDesk(
      {
        silverRates: vi.fn(() => Promise.resolve({ ok: true, categories: [{ ...silver, waitingPaise: state.waiting }] })),
        publish: vi.fn((input: { rows: unknown[]; proposed?: { ratePaisePerGram: number }[] }) => {
          state.waiting = input.proposed?.[0]?.ratePaisePerGram ?? state.waiting;
          return Promise.resolve(published(input.rows.length));
        }),
      },
      'manager',
    );
    return { desk, state };
  }
  /** Sends the first two of three prices at ₹92. */
  async function sendTwo(user: User, desk: ReturnType<typeof fakeDesk>) {
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(3)));
    await user.click(button('Next: check prices'));
    await findButton('Next: send for approval');
    await user.click(tickOf('Kada 2'));
    await user.click(button('Next: send for approval'));
    desk.review.mockResolvedValue(listed([]));
    await user.click(button('Send 2 for approval'));
    await screen.findByText('Sent 2 for approval');
    await screen.findByText('₹92 already waiting');
    desk.review.mockResolvedValue(listed(rowsOf(3).map((row, at) => ({ ...row, waitingRequest: at < 2 }))));
  }
  const sendRest = async (user: User) => {
    await user.click(await findButton('Next: check prices'));
    await findButton('Next: send for approval');
    // The waiting ones start unticked; the third is ticked here.
    if (!tickOf('Kada 2').checked) await user.click(tickOf('Kada 2'));
    await user.click(button('Next: send for approval'));
    await user.click(button('Send 1 for approval'));
    await screen.findByText('Sent 1 for approval');
  };

  it('joins the same batch at the same rate, so the first prices can still be approved', async () => {
    const user = userEvent.setup();
    const { desk } = waitingDesk();
    await sendTwo(user, desk);
    await user.type(box(), '92');
    await sendRest(user);
    expect(calls(desk)[1]!.batchId).toBe(calls(desk)[0]!.batchId);
    expect(calls(desk)[1]!.token).not.toBe(calls(desk)[0]!.token);
  }, 30000);

  it('joins the same batch after the screen is left and opened again', async () => {
    const user = userEvent.setup();
    const { desk } = waitingDesk();
    await sendTwo(user, desk);
    cleanup();
    desk.review.mockResolvedValue(listed([]));
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(3).map((row, at) => ({ ...row, waitingRequest: at < 2 }))));
    await sendRest(user);
    expect(calls(desk)[1]!.batchId).toBe(calls(desk)[0]!.batchId);
  }, 30000);

  it('says on a different rate that the sent prices will be stranded, and ticks them again', async () => {
    const user = userEvent.setup();
    const { desk } = waitingDesk();
    await sendTwo(user, desk);
    await user.type(box(), '95');
    expect(screen.getByText(STRANDED)).toBeInTheDocument();
    await user.click(await findButton('Next: check prices'));
    await findButton('Next: send for approval');
    for (const name of ['Kada 0', 'Kada 1']) expect(tickOf(name)).toBeChecked();
    await user.click(tickOf('Kada 2'));
    await user.click(button('Next: send for approval'));
    await user.click(button('Send 3 for approval'));
    await screen.findByText('Sent 3 for approval');
    expect(calls(desk)[1]!.batchId).not.toBe(calls(desk)[0]!.batchId);
  }, 30000);

  it('forgets the sent batch once the Owner has decided it', async () => {
    const user = userEvent.setup();
    const { desk, state } = waitingDesk();
    await sendTwo(user, desk);
    state.waiting = null;
    cleanup();
    desk.review.mockResolvedValue(listed([]));
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '95');
    expect(screen.queryByText(/already sent/)).not.toBeInTheDocument();
    await user.clear(box());
    await user.type(box(), '92');
    desk.review.mockResolvedValue(listed(rowsOf(3)));
    await user.click(button('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
    await user.click(button('Send 3 for approval'));
    await screen.findByText('Sent 3 for approval');
    expect(calls(desk)[1]!.batchId).not.toBe(calls(desk)[0]!.batchId);
  }, 30000);

  it('forgets the choices made for sent prices once the Owner has decided them', async () => {
    const user = userEvent.setup();
    const { desk, state } = waitingDesk();
    const rows = [reviewRow({ productName: 'Kada 0', handSet: true, now: saved(50000), kept: priced(51500, 50000), calculated: priced(70000) })];
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for/), '92');
    desk.review.mockResolvedValue(listed(rows));
    await user.click(button('Next: check prices'));
    await findButton('Next: send for approval');
    await user.click(tickOf('Kada 0'));
    await user.click(button('Use worked-out price'));
    await user.click(button('Next: send for approval'));
    desk.review.mockResolvedValue(listed([]));
    await user.click(button('Send 1 for approval'));
    await screen.findByText('Sent 1 for approval');
    const choices = () => (JSON.parse(sessionStorage.getItem('argiva.rate-change.real') ?? '{}') as { choices?: object }).choices ?? {};
    await screen.findByText('₹92 already waiting');
    expect(Object.keys(choices())).toHaveLength(1);
    state.waiting = null;
    cleanup();
    show(desk);
    await screen.findByLabelText(/New rate for/);
    await waitFor(() => expect(choices()).toEqual({}));
  }, 30000);

  it('shows the Owner no waiting line', async () => {
    const { desk } = waitingDesk(9200);
    (desk as { role: string }).role = 'owner';
    show(desk);
    await screen.findByLabelText(/New rate for/);
    expect(screen.queryByText(/already waiting/)).not.toBeInTheDocument();
  });
});

describe('a Manager with two silver types', () => {
  type User = ReturnType<typeof userEvent.setup>;
  const second: SilverRate = { ...silver, id: 'silver-800', name: '80% oxidised', ratePaisePerGram: 7000 };
  const calls = (desk: ReturnType<typeof fakeDesk>) => desk.publish.mock.calls.map(([input]) => input as Sent);

  /** Says which rates wait: after a send, those sent. */
  function twoRates(publish?: ReturnType<typeof vi.fn>) {
    const waiting = new Map<string, number>();
    const desk = fakeDesk(
      {
        silverRates: vi.fn(() =>
          Promise.resolve({ ok: true, categories: [silver, second].map((one) => ({ ...one, waitingPaise: waiting.get(one.id) ?? null })) }),
        ),
        publish:
          publish ??
          vi.fn((input: { rows: unknown[]; proposed?: { silverCategoryId: string; ratePaisePerGram: number }[] }) => {
            for (const rate of input.proposed ?? []) waiting.set(rate.silverCategoryId, rate.ratePaisePerGram);
            return Promise.resolve(published(input.rows.length));
          }),
      },
      'manager',
    );
    return { desk, waiting };
  }
  /** Types these rates on step 1 and sends the one price listed. */
  async function sendAt(user: User, desk: ReturnType<typeof fakeDesk>, at: number, rates: { a?: string; b?: string }) {
    cleanup();
    desk.review.mockResolvedValue(listed([]));
    show(desk);
    const boxes = [await screen.findByLabelText(/New rate for 92.5%/), screen.getByLabelText(/New rate for 80%/)];
    if (rates.a) await user.type(boxes[0]!, rates.a);
    if (rates.b) await user.type(boxes[1]!, rates.b);
    desk.review.mockResolvedValue(listed([reviewRow({ productName: `Kada ${at}`, target: { type: 'size', id: `s${at}` } })]));
    await user.click(button('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
    desk.review.mockResolvedValue(listed([]));
    await user.click(button('Send 1 for approval'));
    await screen.findByText('Sent 1 for approval');
    await screen.findByLabelText(/New rate for 92.5%/);
  }

  it('joins the open batch with some or more of its rates, and keeps all of them', async () => {
    const user = userEvent.setup();
    const { desk } = twoRates();
    await sendAt(user, desk, 0, { a: '92' });
    await sendAt(user, desk, 1, { a: '92', b: '80' });
    await sendAt(user, desk, 2, { a: '92' });
    await sendAt(user, desk, 3, { b: '80' });
    expect(new Set(calls(desk).map((call) => call.batchId)).size).toBe(1);
    await sendAt(user, desk, 4, { b: '85' });
    expect(calls(desk)[4]!.batchId).not.toBe(calls(desk)[0]!.batchId);
  }, 60000);

  it('starts again after a send with no answer that the Owner rejected', async () => {
    const user = userEvent.setup();
    const publish = vi.fn().mockRejectedValueOnce(new Error('lost')).mockResolvedValue(published(1));
    const { desk } = twoRates(publish);
    show(desk);
    await user.type(await screen.findByLabelText(/New rate for 92.5%/), '92');
    desk.review.mockResolvedValue(listed(rowsOf(1)));
    await user.click(button('Next: check prices'));
    await user.click(await findButton('Next: send for approval'));
    await user.click(button('Send 1 for approval'));
    await screen.findByRole('alert');
    // Closed: the prices are read again, and no rate waits.
    const reads = desk.silverRates.mock.calls.length;
    await user.click(button('Go back'));
    await waitFor(() => expect(desk.silverRates.mock.calls.length).toBeGreaterThan(reads));
    await user.click(await findButton('Next: send for approval'));
    await user.click(button('Send 1 for approval'));
    await screen.findByText('Sent 1 for approval');
    expect(calls(desk)[1]!.batchId).not.toBe(calls(desk)[0]!.batchId);
    expect(calls(desk)[1]!.token).not.toBe(calls(desk)[0]!.token);
  }, 30000);
});
