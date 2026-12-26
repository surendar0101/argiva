import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Link from 'next/link';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PricesScreen } from '../screen';
import { gstOff, gstOn, pieceRateRow, saved } from '../../../components/admin/prices/fixtures';
import type { PriceDesk } from '../desk';
import { ChangeMany } from './change-many';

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
  window.history.replaceState(null, '', '/admin/prices?tab=many');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Sent = { token: string; rows: { target: { id: string }; expectedVersion: number; expectedFinalPaise: number; typedPricePaise: number }[]; batchId?: string };
const row = (name: string, paise = 45000, over: Parameters<typeof pieceRateRow>[0] = {}) =>
  pieceRateRow({ productName: name, productId: `p-${name}`, label: 'Size 12', target: { type: 'size', id: name }, now: saved(paise), ...over } as never);
const listed = (rows: ReturnType<typeof row>[], over: Record<string, unknown> = {}) => ({
  ok: true as const,
  rows,
  rounding: { stepPaise: 1000, mode: 'nearest' as const },
  gst: gstOff,
  workedOut: [] as string[],
  ...over,
});
const published = (done: number, skipped: unknown[] = []) => ({ ok: true, mode: 'applied', done, skipped });

function fakeDesk(rows: ReturnType<typeof row>[] = [row('Kada')], over: Record<string, unknown> = {}, role: PriceDesk['role'] = 'owner') {
  return {
    space: 'real',
    role,
    person: 'u1',
    pieceRate: vi.fn().mockResolvedValue(listed(rows)),
    publish: vi.fn((input: { rows: unknown[] }) => Promise.resolve(published(input.rows.length))),
    why: vi.fn(),
    ...over,
  } as unknown as PriceDesk & Record<'pieceRate' | 'publish' | 'why', ReturnType<typeof vi.fn>>;
}
const show = (desk: PriceDesk) => render(<ChangeMany desk={desk} lookId="chandni" shopCategories={[]} />);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const tickOf = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: `Tick ${name}, Size 12` });
const priceBox = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name: new RegExp(`New price\\s*for ${name},`) });
const amount = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Amount' });
const status = () => screen.getByRole('status');
const ready = () => screen.findByRole('checkbox', { name: /Tick Kada/ });
const sentBy = (desk: ReturnType<typeof fakeDesk>) => desk.publish.mock.calls.map(([input]) => input as Sent);
async function raise(user: ReturnType<typeof userEvent.setup>, value = '5') {
  await user.click(button('Tick all shown'));
  await user.click(button('%'));
  await user.type(amount(), value);
}

describe('raising and lowering', () => {
  it('reads back a percentage with the first price and the rounding, and sends exactly that', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk([row('Kada'), row('Toe ring', 80000)]);
    show(desk);
    await ready();
    await raise(user);
    expect(status()).toHaveTextContent('Raise 2 prices by 5%: ₹450 → ₹470 (rounded to nearest ₹10)');
    await user.click(button('Publish 2 prices'));
    const sheet = screen.getByRole('dialog', { name: 'Publish 2 prices?' });
    await user.click(within(sheet).getByRole('button', { name: 'Publish 2 prices' }));
    expect(sentBy(desk)[0]).toEqual({
      token: expect.stringMatching(UUID) as string,
      rows: [
        { target: { type: 'size', id: 'Kada' }, expectedVersion: 3, expectedFinalPaise: 47000, typedPricePaise: 47000 },
        { target: { type: 'size', id: 'Toe ring' }, expectedVersion: 3, expectedFinalPaise: 84000, typedPricePaise: 84000 },
      ],
    });
  });

  it('lowers by rupees, and leaves out what would be ₹0 or less', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk([row('Kada'), row('Pin', 1000), row('Bead', 500)]);
    show(desk);
    await ready();
    await user.click(button('Tick all shown'));
    await user.click(button('Lower'));
    await user.type(amount(), '10');
    expect(status()).toHaveTextContent('Lower 1 price by ₹10: ₹450 → ₹440');
    expect(status()).not.toHaveTextContent('rounded');
    expect(screen.getByText('2 are left out: price would be ₹0 or less.')).toBeInTheDocument();
    expect(button('Publish 1 price')).toBeEnabled();
  });

  it('lets a typed price win over the amount and says Typed', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk([row('Kada'), row('Toe ring', 80000)]);
    show(desk);
    await ready();
    await raise(user);
    await user.type(priceBox('Kada'), '503');
    expect(screen.getByText('Typed')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Raise 1 price by 5%: ₹800 → ₹840');
    await user.click(button('Publish 2 prices'));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish 2 prices' }));
    expect(sentBy(desk)[0]!.rows[0]).toMatchObject({ typedPricePaise: 50300, expectedFinalPaise: 50300 });
  });

  it('works before GST and shows what the customer pays', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk([row('Kada', 46350, { now: saved(46400, { beforeGstPaise: 45000 }) })], {
      pieceRate: vi.fn().mockResolvedValue(listed([row('Kada', 46400, { now: saved(46400, { beforeGstPaise: 45000 }) })], { gst: gstOn })),
    });
    show(desk);
    await ready();
    await raise(user);
    expect(status()).toHaveTextContent('Raise 1 price by 5% before GST: ₹464 → ₹484');
    await user.click(button('Publish 1 price'));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish 1 price' }));
    expect(sentBy(desk)[0]!.rows[0]).toMatchObject({ typedPricePaise: 47000, expectedFinalPaise: 48400 });
  });

  it('has one status line', async () => {
    const user = userEvent.setup();
    show(fakeDesk([row('Kada'), row('Pin', 500)]));
    await ready();
    await raise(user);
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });
});

describe('arriving from Products', () => {
  it('ticks only the chosen products, says so, and forgets them', async () => {
    sessionStorage.setItem('argiva.admin.picked.u1', JSON.stringify(['p-Kada', 'p-Toe ring', 'p-Chain', 'p-Anklet']));
    const rows = [row('Kada'), row('Toe ring'), row('Other')];
    const desk = fakeDesk(rows, { pieceRate: vi.fn().mockResolvedValue(listed(rows, { workedOut: ['p-Chain', 'p-Anklet', 'p-Else'] })) });
    show(desk);
    await ready();
    expect(tickOf('Kada')).toBeChecked();
    expect(tickOf('Toe ring')).toBeChecked();
    expect(tickOf('Other')).not.toBeChecked();
    expect(screen.getByText('From Products: 2 products, 2 prices.')).toBeInTheDocument();
    expect(screen.getByText('2 work out their price from the weight. Change their rate in Rate change.')).toBeInTheDocument();
    expect(sessionStorage.getItem('argiva.admin.picked.u1')).toBeNull();
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('starts without an amount left over from before, so nothing is raised unasked or twice', async () => {
    const user = userEvent.setup();
    show(fakeDesk());
    await ready();
    await raise(user);
    cleanup();
    sessionStorage.setItem('argiva.admin.picked.u1', JSON.stringify(['p-Kada']));
    show(fakeDesk([row('Kada', 47000, { expectedVersion: 4 })]));
    await ready();
    expect(amount()).toHaveValue('');
    expect(tickOf('Kada')).toBeChecked();
    expect(status()).not.toHaveTextContent('unticked');
    expect(button('Publish 0 prices')).toBeDisabled();
  });

  it('drops prices typed before, which would win over the new choice', async () => {
    const user = userEvent.setup();
    show(fakeDesk());
    await ready();
    await user.type(priceBox('Kada'), '503');
    cleanup();
    sessionStorage.setItem('argiva.admin.picked.u1', JSON.stringify(['p-Kada']));
    show(fakeDesk());
    await ready();
    expect(priceBox('Kada')).toHaveValue('');
    expect(button('Publish 0 prices')).toBeDisabled();
  });

  it('does not take the real choice in Practice', async () => {
    sessionStorage.setItem('argiva.admin.picked.u1', JSON.stringify(['p-Kada']));
    show(fakeDesk(undefined, { space: 'practice' }));
    await ready();
    expect(tickOf('Kada')).not.toBeChecked();
    expect(sessionStorage.getItem('argiva.admin.picked.u1')).not.toBeNull();
  });

  it('leaves another person’s choice alone', async () => {
    sessionStorage.setItem('argiva.admin.picked.u2', JSON.stringify(['p-Kada']));
    show(fakeDesk());
    await ready();
    expect(tickOf('Kada')).not.toBeChecked();
    expect(screen.queryByText(/From Products/)).not.toBeInTheDocument();
  });
});

describe('publishing', () => {
  const many = (count: number) => Array.from({ length: count }, (_, at) => row(at ? `Item ${at}` : 'Kada'));

  it('freezes the rows of the sheet and names the Manager’s action', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk([row('Kada')], {}, 'manager');
    show(desk);
    await ready();
    await raise(user);
    await user.click(button('Send 1 for approval'));
    expect(screen.getByRole('dialog')).toHaveTextContent('Nothing changes until the Owner approves it.');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Send 1 for approval' }));
    expect(sentBy(desk)[0]!.batchId).toMatch(UUID);
    expect(await screen.findByText('Sent 1 for approval')).toBeInTheDocument();
  });

  it('sends 200 a call, and after a lost answer resends the same rows with the same token', async () => {
    const user = userEvent.setup();
    const publish = vi
      .fn()
      .mockImplementationOnce((input: Sent) => Promise.resolve(published(input.rows.length)))
      .mockRejectedValueOnce(new Error('gone'))
      .mockImplementation((input: Sent) => Promise.resolve(published(input.rows.length)));
    const desk = fakeDesk(many(238), { publish });
    show(desk);
    await ready();
    await raise(user);
    await user.click(button('Publish 238 prices'));
    const sheet = within(screen.getByRole('dialog'));
    await user.click(sheet.getByRole('button', { name: 'Publish 238 prices' }));
    const alert = await sheet.findByRole('alert');
    expect(alert).toHaveTextContent('Published 200. No answer came for the rest, so some of the 38 may have gone through.');
    await user.click(sheet.getByRole('button', { name: 'Publish 38 prices' }));
    const [first, lost, again] = sentBy(desk);
    expect(first!.rows).toHaveLength(200);
    expect(lost!.rows).toHaveLength(38);
    expect(lost!.token).not.toBe(first!.token);
    expect(again).toEqual(lost);
    expect(await screen.findByText('Published 238 prices')).toBeInTheDocument();
    expect(amount()).toHaveValue('');
  }, 60_000);

  it('unticks what changed after a lost answer, so the amount is never applied twice', async () => {
    const user = userEvent.setup();
    const pieceRate = vi
      .fn()
      .mockResolvedValueOnce(listed([row('Kada')]))
      .mockResolvedValue(listed([row('Kada', 47000, { expectedVersion: 4 })]));
    const desk = fakeDesk([], { pieceRate, publish: vi.fn().mockRejectedValue(new Error('gone')) });
    show(desk);
    await ready();
    await raise(user);
    await user.click(button('Publish 1 price'));
    const sheet = within(screen.getByRole('dialog'));
    await user.click(sheet.getByRole('button', { name: 'Publish 1 price' }));
    expect(await sheet.findByRole('alert')).toHaveTextContent('No answer came, so it may or may not have gone through.');
    await user.click(sheet.getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(tickOf('Kada')).not.toBeChecked());
    expect(status()).toHaveTextContent('No answer came for the last send.');
    expect(status()).toHaveTextContent('Changed meanwhile and now unticked: Kada, Size 12.');
    expect(button('Publish 0 prices')).toBeDisabled();
  });

  it('says what was and was not sent when a later part is refused', async () => {
    const user = userEvent.setup();
    const publish = vi
      .fn()
      .mockImplementationOnce((input: Sent) => Promise.resolve(published(input.rows.length)))
      .mockResolvedValue({ ok: false, reason: 'unavailable', message: 'Something went wrong.' });
    show(fakeDesk(many(238), { publish }));
    await ready();
    await raise(user);
    await user.click(button('Publish 238 prices'));
    const sheet = within(screen.getByRole('dialog'));
    await user.click(sheet.getByRole('button', { name: 'Publish 238 prices' }));
    expect(await sheet.findByRole('alert')).toHaveTextContent('Published 200. 38 were not sent. Something went wrong.');
    await user.click(sheet.getByRole('button', { name: 'Go back' }));
    expect(await screen.findByText(/Published 200. 38 were not sent./)).toBeInTheDocument();
  }, 60_000);

  it('leaves skipped rows unticked and named', async () => {
    const user = userEvent.setup();
    const skipped = { target: { type: 'size', id: 'Kada' }, name: 'Kada, Size 12', message: 'This price has changed.' };
    const desk = fakeDesk([row('Kada'), row('Pin')], { publish: vi.fn().mockResolvedValue(published(1, [skipped])) });
    show(desk);
    await ready();
    await raise(user);
    await user.click(button('Publish 2 prices'));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish 2 prices' }));
    expect(await screen.findByText('Kada, Size 12: This price has changed.')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Published 1. 1 was left out. Check it.');
    await waitFor(() => expect(tickOf('Kada')).not.toBeChecked());
    await user.click(button('Show'));
    expect(screen.queryByRole('checkbox', { name: 'Tick Pin, Size 12' })).not.toBeInTheDocument();
    expect(tickOf('Kada')).toBeInTheDocument();
  });

  it('leaves nothing to publish when the prices cannot be read again', async () => {
    const user = userEvent.setup();
    const pieceRate = vi.fn().mockResolvedValueOnce(listed([row('Kada'), row('Pin')])).mockRejectedValue(new Error('gone'));
    show(fakeDesk([], { pieceRate }));
    await ready();
    await raise(user);
    await user.click(button('Publish 2 prices'));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish 2 prices' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the prices.');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Publish \d/ })).not.toBeInTheDocument();
  });

  it('needs a connection', async () => {
    online = false;
    const user = userEvent.setup();
    show(fakeDesk());
    await ready();
    await raise(user);
    expect(button('Publish 1 price')).toBeDisabled();
    expect(screen.getByText('Needs a connection')).toBeInTheDocument();
  });
});

describe('rounding a percentage', () => {
  it('leaves out a price that rounding would move the other way', async () => {
    const user = userEvent.setup();
    show(fakeDesk([row('Kada', 45300)]));
    await ready();
    await raise(user, '0.1');
    expect(screen.getByText('Rounding would lower this price.')).toBeInTheDocument();
    expect(screen.getByText('1 is left out: rounding would move the price the other way.')).toBeInTheDocument();
    expect(button('Publish 0 prices')).toBeDisabled();
    await user.click(button('Lower'));
    expect(screen.queryByText(/other way/)).not.toBeInTheDocument();
    expect(button('Publish 1 price')).toBeEnabled();
  });

  it('says so when rounding leaves the price as it is', async () => {
    const user = userEvent.setup();
    show(fakeDesk([row('Kada', 45000)]));
    await ready();
    await raise(user, '0.1');
    expect(screen.getByText('No change after rounding.')).toBeInTheDocument();
    expect(screen.queryByText(/too large|left out/)).not.toBeInTheDocument();
  });
});

describe('after a publish', () => {
  it('shows Loading while the prices are read again, and drops the big-changes filter', async () => {
    const user = userEvent.setup();
    let arrive: (answer: unknown) => void = () => {};
    const pieceRate = vi
      .fn()
      .mockResolvedValueOnce(listed([row('Kada')]))
      .mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    show(fakeDesk([], { pieceRate }));
    await ready();
    await raise(user, '20');
    await user.click(button('Publish 1 price'));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Show' }));
    expect(button('Show all prices')).toBeInTheDocument();
    await user.click(button('Publish 1 price'));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish 1 price' }));
    await waitFor(() => expect(status()).toHaveTextContent('Loading…'));
    arrive(listed([row('Kada', 54000, { expectedVersion: 4 })]));
    await ready();
    expect(status()).not.toHaveTextContent('Loading…');
    expect(screen.queryByRole('button', { name: 'Show all prices' })).not.toBeInTheDocument();
  });
});

describe('kept work and rows', () => {
  it('brings back ticks, typing and the amount, unticking what changed meanwhile', async () => {
    const user = userEvent.setup();
    show(fakeDesk([row('Kada'), row('Pin')]));
    await ready();
    await raise(user);
    cleanup();
    show(fakeDesk([row('Kada', 46000, { expectedVersion: 4 }), row('Pin')]));
    await ready();
    expect(amount()).toHaveValue('5');
    expect(tickOf('Pin')).toBeChecked();
    expect(tickOf('Kada')).not.toBeChecked();
    expect(status()).toHaveTextContent('Changed meanwhile and now unticked: Kada, Size 12.');
  });

  it('asks why with the new price', async () => {
    const user = userEvent.setup();
    const desk = fakeDesk();
    desk.why.mockReturnValue(new Promise(() => {}));
    show(desk);
    await ready();
    await raise(user);
    await user.click(button('why? Kada, Size 12'));
    expect(desk.why).toHaveBeenCalledWith({ target: { type: 'size', id: 'Kada' }, typedPricePaise: 47000 });
  });

  it('asks before leaving with an amount not published', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Link href="/admin/products">Products</Link>
        <ChangeMany desk={fakeDesk()} lookId="chandni" shopCategories={[]} />
      </>,
    );
    await ready();
    await raise(user);
    await user.click(screen.getByRole('link', { name: 'Products' }));
    expect(screen.getByRole('dialog', { name: '1 price not published.' })).toBeInTheDocument();
  });

  it('goes where the screen says on Back from a tab with nothing behind it', async () => {
    const user = userEvent.setup();
    const home = vi.fn();
    render(<PricesScreen desk={fakeDesk()} content={{ part: 'many', shopCategories: [], lookId: 'chandni' }} fallback={home} />);
    await ready();
    await raise(user);
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(2);
    // Back off the guard's extra step.
    act(() => {
      window.history.replaceState(null, '');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await user.click(button('Leave without publishing'));
    expect(home).toHaveBeenCalledOnce();
  });
});
