import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { choices, silver } from '../../../components/admin/products/fixtures';
import { setup, type Given } from './test-sheet';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.localStorage.setItem('argiva.admin.photo-guide', 'off');
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const file = (name = 'a.jpg', type = 'image/jpeg') => new File(['x'], name, { type });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(600)));
const click = (element: HTMLElement) => act(() => Promise.resolve(void fireEvent.click(element)));
const choose = (files: File[]) => fireEvent.change(screen.getByLabelText('Choose'), { target: { files } });

async function fill() {
  choose([file()]);
  type('Name', 'Toe ring pair');
  type('Category', 'c1');
  await settle();
  type('Silver', '92.5|plain');
  type('Price', '1,240');
  type('Description', 'A plain toe ring.');
  type('Care', 'Wipe dry.');
  await settle();
}

async function open(given?: Given) {
  const made = setup(given);
  await settle();
  return made;
}

describe('the fields', () => {
  it('are in the order of the spec, with silver never filled in', async () => {
    await open();
    const all = document.body.textContent;
    const order = ['Photo', 'Name', 'Category', 'Code', 'Silver', 'Price', 'How many', 'Sizes', 'Description', 'Care', 'More details'];
    let from = 0;
    for (const word of order) {
      const at = all.indexOf(word, from);
      expect(at, word).toBeGreaterThanOrEqual(from);
      from = at + word.length;
    }
    type('Category', 'c1');
    await settle();
    expect(screen.getByLabelText('Silver')).toHaveValue('');
    expect(screen.getByLabelText('How many')).toHaveValue('1');
  });

  it('fills the code and the care from the category, and never over what was typed', async () => {
    const { calls } = await open();
    type('Category', 'c1');
    await settle();
    expect(screen.getByLabelText('Code')).toHaveValue('RNG-0001');
    expect(screen.getByLabelText('Care')).toHaveValue('Wipe with cloth.');
    expect(screen.getByText('From Toe ring pair. Check it.')).toBeInTheDocument();
    type('Code', 'MINE-1');
    type('Care', 'My words');
    type('Category', 'c2');
    await settle();
    expect(screen.getByLabelText('Code')).toHaveValue('MINE-1');
    expect(screen.getByLabelText('Care')).toHaveValue('My words');
    expect(screen.queryByText(/Check it\./)).toBeNull();
    expect(calls.nextCode).toHaveBeenCalledTimes(1);
  });

  it('drops a late answer for a category no longer chosen', async () => {
    const { calls } = await open();
    let late: (code: string) => void = () => {};
    calls.nextCode.mockImplementationOnce(() => new Promise((done) => (late = done)));
    type('Category', 'c1');
    type('Category', 'c2');
    await settle();
    await act(() => Promise.resolve(late('OLD-0009')));
    expect(screen.getByLabelText('Code')).toHaveValue('BNG-0001');
  });

  it('takes the code from the address and says when it is taken', async () => {
    const { calls } = await open({ code: 'ANK-9999', taken: ['ANK-9999'] });
    expect(screen.getByLabelText('Code')).toHaveValue('ANK-9999');
    expect(screen.getByText('Taken')).toBeInTheDocument();
    expect(calls.codeTaken).toHaveBeenCalledWith('ANK-9999');
  });

  it('says why the main button cannot be pressed', async () => {
    await open();
    type('Name', 'Ring');
    type('Category', 'c1');
    await settle();
    type('Silver', '92.5|plain');
    type('Description', 'd');
    const main = button('Save and publish');
    expect(main).toHaveAttribute('aria-disabled', 'true');
    expect(main).toHaveAccessibleDescription('Add a photo and a price');
  });

  it('refuses a file that is not a photo, and a sixth photo', async () => {
    await open();
    choose([file('a.pdf', 'application/pdf')]);
    expect(screen.getByRole('alert')).toHaveTextContent('This file is not a photo');
    choose(Array.from({ length: 6 }, (_, at) => file(`${at}.jpg`)));
    expect(screen.getByText('5 of 5')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('5 photos already. Remove one to add another');
  });
});

describe('the button set of each role', () => {
  it('gives the Owner two buttons', async () => {
    await open();
    expect(button('Save as draft')).toBeInTheDocument();
    expect(button('Save and publish')).toBeInTheDocument();
  });

  it('words the price and the button for a Manager', async () => {
    await open({ role: 'manager' });
    expect(screen.getByLabelText('Price (sent for approval)')).toBeInTheDocument();
    expect(button('Save and send price')).toBeInTheDocument();
  });

  it('gives an Editor only Save draft, and no price', async () => {
    const { calls } = await open({ role: 'catalog_editor' });
    expect(screen.queryByLabelText(/^Price/)).toBeNull();
    expect(screen.queryByText(/weight/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /publish|send/i })).toBeNull();
    type('Name', 'Ring');
    type('Category', 'c1');
    await settle();
    type('Silver', '92.5|plain');
    await click(button('Save draft'));
    expect(calls.create.mock.calls[0]![0].prices).toEqual([]);
  });
});

describe('saving', () => {
  it('creates, uploads and then publishes, in that order, once for a double tap', async () => {
    const { calls, order, leave, said } = await open();
    await fill();
    await act(() => {
      fireEvent.click(button('Save and publish'));
      fireEvent.click(screen.getByRole('button', { name: /Save and publish|Saving/ }));
      return Promise.resolve();
    });
    await settle();
    expect(order).toEqual(['create', 'request', 'finish', 'publish']);
    expect(calls.create).toHaveBeenCalledTimes(1);
    expect(calls.create.mock.calls[0]![0]).toMatchObject({
      details: { name: 'Toe ring pair', code: 'RNG-0001', method: 'piece_rate', tracking: 'count', purity: '92.5', finish: 'plain', sizeListId: null },
      sizes: [{ sizeValueId: null, quantity: 1 }],
      prices: [{ sizeValueId: null, paise: 124000 }],
    });
    const data = calls.publish.mock.calls[0]![0];
    expect(data.get('seenPrices')).toBe('s1:1');
    expect([data.get('id'), data.get('expectedVersion')]).toEqual(['p1', '3']);
    expect(said()).toMatchObject({ words: 'Published Toe ring pair.' });
    expect(leave).toHaveBeenCalled();
  });

  it('keeps the draft and does not publish when a photo fails, and tries again', async () => {
    const { calls, order } = await open({ failPuts: 1 });
    await fill();
    await click(button('Save and publish'));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('Saved as a draft. 1 photo did not upload');
    expect(calls.publish).not.toHaveBeenCalled();
    await click(button('Try again'));
    await settle();
    expect(order.at(-1)).toBe('publish');
    expect(calls.create).toHaveBeenCalledTimes(1);
  });

  it('sends the same token again after no answer, and a new one once something has changed', async () => {
    const { calls } = await open();
    await fill();
    calls.create.mockRejectedValue(new Error('gone'));
    const press = async () => {
      await click(button('Save as draft'));
      await settle();
    };
    await press();
    expect(screen.getByRole('alert')).toHaveTextContent('could not be reached');
    expect(screen.getByLabelText('Name')).toHaveValue('Toe ring pair');
    await press();
    // Changed, it would be a second product if the first was saved: asked first.
    type('Name', 'Other');
    await press();
    expect(calls.create).toHaveBeenCalledTimes(2);
    const ask = within(screen.getByRole('dialog', { name: 'Send it again?' }));
    expect(ask.getByText(/may have been saved already: look in Products first/)).toBeInTheDocument();
    await click(ask.getByRole('button', { name: 'Send it again' }));
    await settle();
    const tokens = calls.create.mock.calls.map(([input]) => input.token);
    expect(tokens[1]).toBe(tokens[0]);
    expect(tokens[2]).not.toBe(tokens[0]);
  });

  it('asks before sending again what got no answer more than a day ago', async () => {
    const { calls } = await open();
    await fill();
    calls.create.mockRejectedValueOnce(new Error('gone'));
    await click(button('Save as draft'));
    await settle();
    vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
    await click(button('Save as draft'));
    await settle();
    expect(calls.create).toHaveBeenCalledTimes(1);
    const ask = screen.getByRole('dialog', { name: 'Send it again?' });
    // Closing the question goes back to the sheet, with everything still typed.
    fireEvent.click(within(ask).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Send it again?' })).toBeNull();
    expect(screen.getByLabelText('Name')).toHaveValue('Toe ring pair');
  });

  it('still doubts the first try when the second finds the sign-in ended', async () => {
    const { calls } = await open();
    await fill();
    calls.create.mockRejectedValueOnce(new Error('gone'));
    calls.create.mockResolvedValueOnce({ ok: false, reason: 'signed_out', message: 'You are signed out.' });
    for (let at = 0; at < 3; at += 1) {
      await click(button('Save as draft'));
      await settle();
    }
    const tokens = calls.create.mock.calls.map(([input]) => input.token);
    expect(new Set(tokens).size).toBe(1);
    expect(tokens).toHaveLength(3);
  });

  it('Back during a save asks nothing, nothing can be changed, and leaving stops before Publish', async () => {
    const { calls, unmount, leave } = await open();
    await fill();
    let made: (answer: Awaited<ReturnType<typeof calls.create>>) => void = () => {};
    calls.create.mockReturnValueOnce(new Promise((resolve) => (made = resolve)));
    await click(button('Save and publish'));
    expect(screen.getByLabelText('Name')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Remove photo 1' })).toBeNull();
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.queryByRole('dialog', { name: 'Keep this as a draft?' })).toBeNull();
    unmount();
    made({ ok: true, id: 'p1', version: 2, code: 'RNG-0001', prices: 's1:1' });
    await settle();
    expect(calls.publish).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
  });

  it('does not call it a draft when Publish got no answer', async () => {
    const { calls } = await open();
    await fill();
    calls.publish.mockRejectedValueOnce(new Error('gone'));
    await click(button('Save and publish'));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('No answer came. Open the product to see whether it is live.');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open the product' })).toHaveAttribute('href', '/admin/products/p1');
  });

  it('does not send a photo twice when only its answer was lost', async () => {
    const { calls } = await open({ finishes: ['lost'] });
    await fill();
    await click(button('Save and publish'));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('it may be there already');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(calls.publish).not.toHaveBeenCalled();
  });

  it('does not send it twice either when the answer is lost on trying again', async () => {
    const { order } = await open({ finishes: ['retry', 'retry', 'lost'] });
    await fill();
    await click(button('Save and publish'));
    // The wait before the automatic second try.
    await act(() => vi.advanceTimersByTimeAsync(2000));
    await settle();
    await click(button('Try again'));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('it may be there already');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(order.filter((one) => one === 'request')).toHaveLength(1);
  });

  it('keeps the keyboard’s place on the button in More details, and fills no box during a save', async () => {
    const { calls } = await open();
    await fill();
    let care: (found: { care: string; from: string }) => void = () => {};
    calls.careFrom.mockReturnValueOnce(new Promise((resolve) => (care = resolve)));
    type('Category', 'c2');
    await settle();
    fireEvent.click(screen.getByText('More details'));
    calls.create.mockReturnValueOnce(new Promise(() => {}));
    const go = button('Save draft and open the full page');
    go.focus();
    await click(go);
    expect(calls.create).toHaveBeenCalled();
    expect(go).toBeEnabled();
    expect(go).toHaveFocus();
    care({ care: 'Late words.', from: 'Another' });
    await settle();
    expect(screen.getByLabelText('Care')).not.toHaveValue('Late words.');
  });

  it('says that a Manager’s draft sent its price too', async () => {
    const { said } = await open({ role: 'manager' });
    await fill2('Price (sent for approval)');
    await click(button('Save as draft'));
    await settle();
    expect(said()).toMatchObject({ words: 'Saved Toe ring pair as a draft. Price sent for approval.' });
  });

  it('puts in the next code when the one filled in was taken meanwhile', async () => {
    const { calls } = await open();
    await fill();
    calls.create.mockResolvedValueOnce({ ok: false, reason: 'duplicate_code', message: 'This product code is already used.' });
    calls.nextCode.mockResolvedValueOnce('RNG-0002');
    await click(button('Save as draft'));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('That code was just taken. The code is now RNG-0002. Save again.');
    expect(screen.getByLabelText('Code')).toHaveValue('RNG-0002');
  });

  it('keeps what was typed when the sign-in has ended or another person signed in', async () => {
    const { calls } = await open();
    await fill();
    calls.create.mockResolvedValueOnce({ ok: false, reason: 'signed_out', message: 'You are signed out.' });
    await click(button('Save as draft'));
    expect(screen.getByRole('alert')).toHaveTextContent('You are signed out.');
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('target', '_blank');
    expect(screen.getByLabelText('Name')).toHaveValue('Toe ring pair');
  });

  it('cannot save offline, and typing goes on', async () => {
    const { online } = await open();
    await fill();
    act(() => online.set(false));
    expect(button('Save and publish')).toHaveAccessibleDescription('Needs a connection');
    expect(button('Save as draft')).toHaveAttribute('aria-disabled', 'true');
    type('Name', 'More');
    expect(screen.getByLabelText('Name')).toHaveValue('More');
  });

  it('sends a Manager’s price and does not publish', async () => {
    const { calls, said } = await open({ role: 'manager' });
    await fill2('Price (sent for approval)');
    await click(button('Save and send price'));
    await settle();
    expect(calls.publish).not.toHaveBeenCalled();
    expect(said()).toMatchObject({ words: 'Saved Toe ring pair. Price sent for approval.' });
  });
});

async function fill2(price: string) {
  choose([file()]);
  type('Name', 'Toe ring pair');
  type('Category', 'c1');
  await settle();
  type('Silver', '92.5|plain');
  type(price, '1240');
  type('Description', 'A plain toe ring.');
}

describe('sizes', () => {
  it('opens the table, fills the same price for all ticked and sends each size', async () => {
    const { calls } = await open();
    await fill();
    fireEvent.click(button('Ring sizes'));
    fireEvent.click(screen.getByLabelText('Make size 12'));
    fireEvent.click(screen.getByLabelText('Make size 14'));
    type('Same price for all ticked', '500');
    fireEvent.click(button('Fill'));
    await click(button('Save as draft'));
    await settle();
    expect(calls.create.mock.calls[0]![0]).toMatchObject({
      details: { sizeListId: 'l1' },
      sizes: [{ sizeValueId: 'v12', quantity: 1 }, { sizeValueId: 'v14', quantity: 1 }],
      prices: [{ sizeValueId: 'v12', paise: 50000 }, { sizeValueId: 'v14', paise: 50000 }],
    });
  });

  it('works the price out from the weight with the shop’s own calculation', async () => {
    const { calls } = await open();
    await fill();
    fireEvent.click(screen.getByText('More details'));
    fireEvent.click(button('Work it out from the weight'));
    expect(screen.getByLabelText('Silver')).toHaveValue('');
    type('Silver', silver.id);
    expect(button('Save as draft')).toHaveAttribute('aria-disabled', 'true');
    type('Weight (g)', '10');
    fireEvent.click(button('Use ₹1,300'));
    expect(screen.getByLabelText('Price')).toHaveValue('1300');
    await click(button('Save as draft'));
    await settle();
    expect(calls.create.mock.calls[0]![0].details).toMatchObject({ method: 'calculator', silverCategoryId: silver.id });
    expect(calls.create.mock.calls[0]![0].sizes).toEqual([{ sizeValueId: null, quantity: 1, weightCentigrams: 1000 }]);
  });
});

describe('closing and empty shops', () => {
  it('stays open when the photo guide inside it is closed by Escape', async () => {
    const { leave } = await open();
    type('Name', 'Ring');
    fireEvent.click(button('How to take a good photo'));
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'How to take a good photo' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'How to take a good photo' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Keep this as a draft?' })).toBeNull();
    expect(leave).not.toHaveBeenCalled();
  });

  it('closes at once with nothing typed', async () => {
    const { leave } = await open();
    fireEvent.click(button('Close'));
    expect(leave).toHaveBeenCalledWith('/admin/products');
  });

  it('asks before typing is lost', async () => {
    const { leave, calls } = await open();
    type('Name', 'Ring');
    fireEvent.click(button('Close'));
    const ask = within(screen.getByRole('dialog', { name: 'Keep this as a draft?' }));
    expect(ask.getByRole('button', { name: 'Keep draft' })).toHaveAccessibleDescription('A draft needs a category and a silver type');
    fireEvent.click(ask.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('dialog', { name: 'Keep this as a draft?' })).toBeNull();
    fireEvent.click(button('Close'));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await settle();
    expect(leave).toHaveBeenCalledWith('/admin/products');
    expect(calls.create).not.toHaveBeenCalled();
  });

  it.each([
    ['owner', 'Add a category first.'],
    ['manager', 'Ask the Owner to add a category'],
  ] as const)('says what working from the weight needs with no silver types (%s)', async (role, words) => {
    await open({ role, choices: { ...choices, silver: [] } });
    fireEvent.click(screen.getByText('More details'));
    fireEvent.click(button('Work it out from the weight'));
    expect(screen.getByText(words, { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Categories' }) === null).toBe(role !== 'owner');
  });

  it('offers one size only, and a link to make a size list, when there are none', async () => {
    await open({ choices: { ...choices, sizeLists: [] } });
    expect(button('One size')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Make a size list' })).toHaveAttribute('href', '/admin/lists');
  });
});
