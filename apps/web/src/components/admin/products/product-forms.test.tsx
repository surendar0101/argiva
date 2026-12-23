import { generateCompositionLabel } from '@argiva/domain';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readOverridesForm } from '../../../lib/product-form';
import type { CodeState, PricingFormState } from '../form-state';
import { ChargesForm } from './charges-form';
import { DetailsForm } from './details-form';
import { choices, product, silver } from './fixtures';
import { SizeListForm } from './list-forms';
import { AddPiecesForm, PieceMoves } from './piece-forms';
import { PriceForm } from './price-form';
import { PriceStep } from './price-step';
import { ProductActionButtons } from './product-action-buttons';
import { SizesForm } from './sizes-form';

vi.mock('../navigate', () => ({ reloadPage: vi.fn() }));
afterEach(cleanup);

type Action = (data: FormData) => Promise<PricingFormState>;
const action = (state: PricingFormState = { status: 'saved', message: 'Saved.' }) => vi.fn<Action>().mockResolvedValue(state);
const sent = (spy: ReturnType<typeof action>) => Object.fromEntries(spy.mock.calls[0]![0]);
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const suggest = () => vi.fn<(id: string) => Promise<CodeState>>().mockResolvedValue({ status: 'code', code: 'R-1' });

/** Every box a person can fill in has an explanation tied to it. */
function expectExplained(container: HTMLElement) {
  const controls = [...container.querySelectorAll<HTMLElement>('input:not([type="hidden"]), select, textarea')];
  expect(controls.length).toBeGreaterThan(0);
  for (const control of controls) expect(control, control.getAttribute('name') ?? control.id).toHaveAccessibleDescription(/\S/);
}

describe('the details step', () => {
  it('starts empty, explains every box and shows no label until the silver is known', () => {
    const { container } = render(<DetailsForm action={action()} suggest={suggest()} choices={choices} />);
    expect(screen.getByLabelText('Name')).toHaveValue('');
    expect(screen.getByLabelText('How you keep count')).toHaveValue('');
    expect(screen.getByLabelText('How the price is set')).toHaveValue('');
    expect(screen.queryByText(/Label customers will see/)).not.toBeInTheDocument();
    expectExplained(container);
  });

  it('names the "Size lists and tags" screen wherever it sends a person', () => {
    render(<DetailsForm action={action()} suggest={suggest()} choices={{ ...choices, occasions: [], styles: [] }} />);
    expect(screen.getByLabelText('Size list')).toHaveAccessibleDescription(/Size lists are made on the Size lists and tags screen\./);
    expect(screen.getByLabelText('Low-stock limit')).toHaveAccessibleDescription(/the overall limit from the Size lists and tags screen\./);
    expect(screen.getAllByText('None yet. Add them on the Size lists and tags screen.')).toHaveLength(2);
  });

  it('shows the generated composition label for a piece-rate choice and for a silver category', async () => {
    render(<DetailsForm action={action()} suggest={suggest()} choices={choices} />);
    await userEvent.selectOptions(screen.getByLabelText('How the price is set'), 'piece_rate');
    await userEvent.selectOptions(screen.getByLabelText('Purity'), '92.5');
    await userEvent.selectOptions(screen.getByLabelText('Finish'), 'plain');
    expect(screen.getByTestId('composition')).toHaveTextContent(
      generateCompositionLabel({ purity: '92.5', purityVerified: false, finish: 'plain' }),
    );
    await userEvent.click(screen.getByLabelText('Purity checked'));
    expect(screen.getByTestId('composition')).toHaveTextContent('925 sterling silver');

    await userEvent.selectOptions(screen.getByLabelText('How the price is set'), 'calculator');
    expect(screen.queryByLabelText('Purity')).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Silver category'), 's1');
    expect(screen.getByTestId('composition')).toHaveTextContent(generateCompositionLabel(silver));
    expect(screen.getByLabelText('Show “Design charge”')).toBeInTheDocument();
  });

  it('fills in a suggested code', async () => {
    const ask = suggest();
    render(<DetailsForm action={action()} suggest={ask} choices={choices} />);
    await userEvent.selectOptions(screen.getByLabelText('Shop category'), 'c1');
    await click('Suggest a code');
    await waitFor(() => expect(screen.getByLabelText('Product code')).toHaveValue('R-1'));
    expect(ask).toHaveBeenCalledWith('c1');
  });

  it('keeps everything typed after a refusal, with the message at its box', async () => {
    const save = action({ status: 'error', field: 'code', message: 'This product code is already used.' });
    render(<DetailsForm action={save} suggest={suggest()} choices={choices} />);
    await userEvent.type(screen.getByLabelText('Name'), 'Toe ring');
    await userEvent.type(screen.getByLabelText('Product code'), 'TR-1');
    await userEvent.type(screen.getByLabelText('Description'), 'Plain band');
    await userEvent.click(screen.getByLabelText('Wedding'));
    await click('Save and continue');
    await waitFor(() => expect(screen.getByLabelText('Product code')).toHaveFocus());
    expect(screen.getByLabelText('Product code')).toHaveAccessibleDescription(/already used/);
    expect(screen.getByLabelText('Name')).toHaveValue('Toe ring');
    expect(screen.getByLabelText('Description')).toHaveValue('Plain band');
    expect(screen.getByLabelText('Wedding')).toBeChecked();
  });

  it('shows current values, and fixes tracking and pricing once there are pieces', async () => {
    const save = action();
    render(<DetailsForm action={save} suggest={suggest()} choices={choices} initial={product} />);
    expect(screen.getByLabelText('Name')).toHaveValue('Kada');
    expect(screen.queryByLabelText('How you keep count')).not.toBeInTheDocument();
    expect(screen.getByText(/cannot be changed now/)).toBeInTheDocument();
    await click('Save details');
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save)).toMatchObject({ id: 'p1', expectedVersion: '2', tracking: 'piece', method: 'calculator', silverCategoryId: 's1' });
  });
});

describe('the sizes boxes', () => {
  it('offers sizes in use, ticks the saved ones and takes weights only when asked', async () => {
    const save = action();
    const { container } = render(<SizesForm action={save} product={{ ...product, tracking: 'count' }} list={choices.sizeLists[0]!} />);
    expect(screen.getByLabelText('Size 12')).toBeChecked();
    expect(screen.getByLabelText('Size 14')).not.toBeChecked();
    expect(screen.queryByLabelText('Size 16')).not.toBeInTheDocument();
    expectExplained(container);
    await userEvent.type(screen.getByLabelText('Weight of Size 12 (grams)'), '24.1');
    await click('Save sizes');
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save)).toMatchObject({ productId: 'p1', expectedVersion: '2', 'size-v12': 'yes', 'weight-v12': '24.1', takesWeights: 'yes' });
  });

  it.each([
    ['by piece', {}],
    ['piece rate', { tracking: 'count' as const, method: 'piece_rate' as const }],
  ])('has no weight boxes for a product %s', (_name, over) => {
    const { container } = render(<SizesForm action={action()} product={{ ...product, ...over }} list={choices.sizeLists[0]!} />);
    expect(screen.queryByLabelText(/Weight of/)).not.toBeInTheDocument();
    expect(container.querySelector('[name="takesWeights"]')).toBeNull();
  });

  it('offers the one size of a product without a size list', () => {
    render(<SizesForm action={action()} product={{ ...product, sizeListId: null, sizes: [] }} list={null} />);
    expect(screen.getByLabelText('One size')).toBeChecked();
  });
});

describe('adding pieces', () => {
  it('shows how the typed weights are read before anything is saved', async () => {
    const save = action();
    const { container } = render(<AddPiecesForm action={save} product={product} />);
    expectExplained(container);
    expect(screen.getByLabelText('Weights in grams')).toHaveAccessibleDescription(/use a dot for grams, one per line/i);
    await userEvent.type(screen.getByLabelText('Weights in grams'), '24, 6');
    expect(screen.getByTestId('weight-preview')).toHaveTextContent('This adds 2 pieces: 24 g, 6 g.');
    expect(save).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Weights in grams'), '{Enter}24,6');
    expect(screen.getByTestId('weight-preview')).toHaveTextContent(/"24,6" is not a weight.*with a dot/);
  });

  it('offers a number of pieces only for piece rate', () => {
    const view = render(<AddPiecesForm action={action()} product={product} />);
    expect(screen.queryByLabelText('Or how many pieces')).not.toBeInTheDocument();
    view.rerender(<AddPiecesForm action={action()} product={{ ...product, method: 'piece_rate' }} />);
    expect(screen.getByLabelText('Or how many pieces')).toBeInTheDocument();
  });

  it('keeps the weights after a refusal, and empties them after saving', async () => {
    const save = action({ status: 'error', message: 'Changed.', reload: true });
    const view = render(<AddPiecesForm action={save} product={product} />);
    await userEvent.type(screen.getByLabelText('Weights in grams'), '5');
    await click('Add pieces');
    await screen.findByRole('alert');
    expect(screen.getByLabelText('Weights in grams')).toHaveValue('5');
    view.unmount();
    render(<AddPiecesForm action={action({ status: 'saved', message: 'Added 1 piece: K-1-2.' })} product={product} />);
    await userEvent.type(screen.getByLabelText('Weights in grams'), '5');
    await click('Add pieces');
    await screen.findByText('Added 1 piece: K-1-2.');
    expect(screen.getByLabelText('Weights in grams')).toHaveValue('');
    expect(screen.getByTestId('weight-preview')).toBeEmptyDOMElement();
  });
});

describe('marking pieces', () => {
  const piece = product.pieces[0]!;
  const buttons = () => screen.queryAllByRole('button').map((button) => button.textContent);

  it.each([
    ['catalog_editor', 'available', ['Mark K-1-1 sold', 'Withdraw K-1-1']],
    ['catalog_editor', 'sold', []],
    ['manager', 'sold', ['Put K-1-1 back']],
    ['owner', 'withdrawn', ['Put K-1-1 back']],
    ['catalog_editor', 'waiting_price', ['Withdraw K-1-1']],
  ] as const)('offers %s what they may do with a piece that is %s', (role, state, names) => {
    render(<PieceMoves action={action()} piece={{ ...piece, state }} role={role} />);
    expect(buttons()).toEqual(names);
  });

  it('sends the move and says what happened', async () => {
    const save = action({ status: 'saved', message: 'Saved. The piece is now: sold.' });
    render(<PieceMoves action={save} piece={{ ...piece, state: 'available' }} role="owner" />);
    await click('Mark K-1-1 sold');
    expect(await screen.findByText('Saved. The piece is now: sold.')).toBeInTheDocument();
    expect(sent(save)).toEqual({ pieceId: 'x1', expectedVersion: '1', to: 'sold' });
  });
});

describe('a price box', () => {
  const target = { type: 'size' as const, id: 'z12', name: 'Size 12', priceVersion: 3 };

  it('tells a Manager the price goes for approval, and an Owner that it saves', () => {
    const view = render(<PriceForm action={action()} target={target} calculator manager />);
    expect(screen.getByRole('button', { name: 'Send price for Size 12 for approval' })).toBeInTheDocument();
    view.rerender(<PriceForm action={action()} target={target} calculator={false} manager={false} />);
    expect(screen.getByRole('button', { name: 'Save price for Size 12' })).toBeInTheDocument();
  });

  it('sends what was typed with the price version, and keeps it after a refusal', async () => {
    const save = action({ status: 'error', field: 'price', message: 'Enter the amount in digits.' });
    const { container } = render(<PriceForm action={save} target={target} calculator={false} manager={false} />);
    expectExplained(container);
    await userEvent.type(screen.getByLabelText('Price of Size 12 in rupees, before GST'), '12x');
    await click('Save price for Size 12');
    await screen.findByRole('alert');
    expect(screen.getByLabelText('Price of Size 12 in rupees, before GST')).toHaveValue('12x');
    expect(sent(save)).toEqual({ targetType: 'size', targetId: 'z12', expectedVersion: '3', priceRequired: 'yes', price: '12x' });
  });
});

describe('charge changes', () => {
  it('shows each usual charge and sends the choice for it', async () => {
    const save = action();
    const { container } = render(
      <ChargesForm action={save} hidden={{ productId: 'p1', expectedVersion: 2 }} base={silver.lines} overrides={[]} submitLabel="Save charges" />,
    );
    const group = within(screen.getByRole('group', { name: 'Design charge' }));
    await userEvent.selectOptions(group.getByLabelText('For this product'), 'change');
    expect(group.getByLabelText('Amount (rupees)')).toHaveValue('300');
    expectExplained(container);
    await click('Save charges');
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save)).toMatchObject({ productId: 'p1', expectedVersion: '2', baseId: 'design', 'mode-design': 'change', 'value-design': '300' });
  });
});

describe('charges on the price step', () => {
  const step = (role: string, state: 'draft' | 'published' | 'archived') =>
    render(
      <PriceStep
        product={{ ...product, state }}
        role={role}
        silver={silver}
        suggestions={{}}
        stale={new Set()}
        actions={{ savePrice: action(), saveCharges: action(), savePieceCharges: action() }}
        sizesLink="step 3"
        decideLink={(label) => label}
        next={null}
      />,
    );

  it('does not tell an Owner or Manager of an archived product that only they change charges', () => {
    for (const role of ['owner', 'manager']) {
      step(role, 'archived');
      expect(screen.queryByText('Only the Owner and Managers change charges.')).not.toBeInTheDocument();
      expect(screen.getByText('The charges of an archived product cannot be changed.')).toBeInTheDocument();
      cleanup();
    }
    step('catalog_editor', 'draft');
    expect(screen.getByText('Only the Owner and Managers change charges.')).toBeInTheDocument();
  });
});

describe('a change to a charge that is gone', () => {
  it('is dropped when the charges are saved as the screen shows them', async () => {
    const save = action();
    const polish = { id: 'polish', name: 'Polish', basis: 'fixed' as const, value: 5000, customerVisible: true };
    render(
      <ChargesForm
        action={save}
        hidden={{ pieceId: 'x1', expectedVersion: 1 }}
        base={silver.lines}
        overrides={[{ kind: 'remove', id: 'gone' }, { kind: 'add', line: polish }]}
        submitLabel="Save charges"
        subject="piece"
      />,
    );
    await click('Save charges');
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(readOverridesForm(save.mock.calls[0]![0])).toEqual({ ok: true, input: [{ kind: 'add', line: polish }] });
  });
});

describe('a size list', () => {
  const list = choices.sizeLists[0]!;

  it('keeps the order shown, and can add, move and remove sizes', async () => {
    const save = action();
    const { container } = render(<SizeListForm action={save} list={list} />);
    expectExplained(container);
    await click('Move size 2 up');
    await click('Remove size 3');
    await click('Add a size');
    await userEvent.type(screen.getByLabelText('Size 3'), '18');
    await click('Save Ring sizes');
    await waitFor(() => expect(save).toHaveBeenCalled());
    const data = save.mock.calls[0]![0];
    const keys = data.getAll('valueKey') as string[];
    expect(keys.map((key) => data.get(`label-${key}`))).toEqual(['14', '12', '18']);
    expect(keys.map((key) => data.get(`valueId-${key}`))).toEqual(['v14', 'v12', null]);
  });

  it('empties the form for a new list after it is saved', async () => {
    render(<SizeListForm action={action()} />);
    await userEvent.type(screen.getByLabelText('Name of the list'), 'Bangles');
    await click('Add a size');
    await userEvent.type(screen.getByLabelText('Size 1'), '2.4');
    await click('Add size list');
    await screen.findByText('Saved.');
    expect(screen.getByLabelText('Name of the list')).toHaveValue('');
    expect(screen.queryByLabelText('Size 1')).not.toBeInTheDocument();
  });
});

describe('the copy button', () => {
  it('sends the same token when tapped again, so only one copy is made', async () => {
    const copy = action({ status: 'error', message: 'No answer.' });
    render(<ProductActionButtons product={product} role="catalog_editor" copy={copy} archive={action()} restore={action()} />);
    await click('Copy this product');
    await click('Copy this product');
    await waitFor(() => expect(copy).toHaveBeenCalledTimes(2));
    const [first, second] = copy.mock.calls.map(([data]) => data.get('token'));
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
  });
});
