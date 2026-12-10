import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { goTo, reloadPage } from '../navigate';
import type { PricingFormState } from '../form-state';
import { CategoryEditor } from './category-editor';
import { SettingsForm } from './settings-form';
import { TemplateEditor } from './template-editor';

vi.mock('../navigate', () => ({ goTo: vi.fn(), reloadPage: vi.fn() }));

type Action = (data: FormData) => Promise<PricingFormState>;
const action = (state: PricingFormState = { status: 'saved', message: 'Saved. The change applies now.' }) =>
  vi.fn<Action>().mockResolvedValue(state);
const sent = (spy: ReturnType<typeof action>, call = 0) => spy.mock.calls[call]![0];
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) => userEvent.type(screen.getByLabelText(label), value);
const group = (number: number) => within(screen.getByRole('group', { name: `Charge ${number}` }));

const existing = {
  id: '11111111-1111-4111-8111-111111111111',
  version: 3,
  name: 'Hand-made',
  ratePaisePerGram: 120050,
  purity: '92.5' as const,
  purityVerified: true,
  finish: 'oxidised' as const,
  active: true,
  lines: [
    { id: 'design', name: 'Design', basis: 'fixed' as const, value: 30000, customerVisible: true },
    { id: 'waste', name: 'Wastage', basis: 'percent' as const, value: 250, percentOf: 'running_total' as const, customerVisible: false },
  ],
};
const templates = [{ id: 't1', name: 'Usual', lines: existing.lines }];

/** Every box a person can fill in has a one-line explanation tied to it. */
function expectExplained(container: HTMLElement) {
  const controls = [...container.querySelectorAll<HTMLElement>('input:not([type="hidden"]), select, textarea')];
  expect(controls.length).toBeGreaterThan(0);
  for (const control of controls) expect(control, control.getAttribute('name') ?? control.id).toHaveAccessibleDescription(/\S/);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('a new category', () => {
  it('has nothing filled in or invented', () => {
    render(<CategoryEditor action={action()} templates={[]} />);
    expect(screen.getByLabelText('Name')).toHaveValue('');
    expect(screen.getByLabelText('Silver rate per gram (rupees)')).toHaveValue('');
    expect(screen.getByLabelText('Purity')).toHaveValue('');
    expect(screen.getByLabelText('Finish')).toHaveValue('');
    expect(screen.getByLabelText('Purity checked')).not.toBeChecked();
    // The stored default: a category is active until deactivated.
    expect(screen.getByLabelText('Active')).toBeChecked();
    expect(screen.queryByRole('group', { name: /Charge 1/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Template')).not.toBeInTheDocument();
    expect(within(screen.getByLabelText('Purity')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Choose…', '92.5% silver', '80% silver', '60% silver', 'Other',
    ]);
    expect(within(screen.getByLabelText('Finish')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Choose…', 'Plain', 'Oxidised', 'Rose-gold finish',
    ]);
  });

  it('adds charges with their own new entries and sends them in order', async () => {
    const save = action();
    const { container } = render(<CategoryEditor action={save} templates={[]} />);
    await type('Name', 'Hand-made');
    await type('Silver rate per gram (rupees)', '1,200.5');
    await userEvent.selectOptions(screen.getByLabelText('Purity'), '92.5');
    await userEvent.selectOptions(screen.getByLabelText('Finish'), 'plain');
    await click('Add a charge');
    expect(group(1).getByLabelText('Charge name')).toHaveFocus();
    expect(group(1).getByLabelText('Worked out as')).toHaveValue('');
    expect(group(1).getByLabelText('Customers may see it')).not.toBeChecked();
    await userEvent.type(group(1).getByLabelText('Charge name'), 'Design');
    await userEvent.selectOptions(group(1).getByLabelText('Worked out as'), 'fixed');
    expect(group(1).queryByLabelText('Percentage of')).not.toBeInTheDocument();
    await userEvent.type(group(1).getByLabelText('Amount (rupees)'), '300');
    await click('Add a charge');
    await userEvent.type(group(2).getByLabelText('Charge name'), 'Wastage');
    await userEvent.selectOptions(group(2).getByLabelText('Worked out as'), 'percent');
    expect(group(2).getByLabelText('Percentage of')).toHaveValue('');
    await userEvent.type(group(2).getByLabelText('Percentage'), '2.5');
    await userEvent.selectOptions(group(2).getByLabelText('Percentage of'), 'silver_value');
    expectExplained(container);
    await click('Save category');
    await waitFor(() => expect(save).toHaveBeenCalled());
    const data = sent(save);
    const ids = data.getAll('lineId') as string[];
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(data.get(`line-${ids[0]}-name`)).toBe('Design');
    expect(data.get(`line-${ids[1]}-percentOf`)).toBe('silver_value');
    expect(data.get('rate')).toBe('1,200.5');
    expect(data.has('id')).toBe(false);
  });

  it('makes entries without crypto.randomUUID, which plain network addresses do not have', async () => {
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    render(<CategoryEditor action={action()} templates={[]} />);
    await click('Add a charge');
    expect(group(1).getByLabelText('Charge name')).toBeInTheDocument();
    // Back to the built-in one.
    delete (crypto as { randomUUID?: unknown }).randomUUID;
  });

  it('stops at 20 charges and says why', async () => {
    const full = { ...existing, lines: Array.from({ length: 20 }, (_, i) => ({ ...existing.lines[0]!, id: `l${i}`, name: `C${i}` })) };
    render(<CategoryEditor action={action()} initial={full} templates={templates} />);
    await click('Add a charge');
    expect(screen.getByRole('alert')).toHaveTextContent('Use at most 20 charges.');
    expect(screen.queryByRole('group', { name: 'Charge 21' })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Template'), 't1');
    await click('Add its charges');
    expect(screen.getByRole('alert')).toHaveTextContent('20 charges');
    expect(screen.queryByRole('group', { name: 'Charge 21' })).not.toBeInTheDocument();
  });

  it('copies a template’s charges with new entries, keeping what was already there', async () => {
    const save = action();
    render(<CategoryEditor action={save} templates={templates} />);
    await click('Add a charge');
    await userEvent.type(group(1).getByLabelText('Charge name'), 'Mine');
    await userEvent.selectOptions(screen.getByLabelText('Template'), 't1');
    await click('Add its charges');
    await userEvent.selectOptions(screen.getByLabelText('Template'), 't1');
    await click('Add its charges');
    expect(group(1).getByLabelText('Charge name')).toHaveValue('Mine');
    expect(group(2).getByLabelText('Charge name')).toHaveValue('Design');
    expect(group(2).getByLabelText('Amount (rupees)')).toHaveValue('300');
    expect(group(3).getByLabelText('Percentage')).toHaveValue('2.5');
    expect(group(3).getByLabelText('Percentage of')).toHaveValue('running_total');
    await click('Save category');
    await waitFor(() => expect(save).toHaveBeenCalled());
    const ids = sent(save).getAll('lineId') as string[];
    expect(new Set(ids).size).toBe(5);
    expect(ids).not.toContain('design');
  });

  it('asks for a template to be chosen first', async () => {
    render(<CategoryEditor action={action()} templates={templates} />);
    await click('Add its charges');
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a template first.');
  });

  it('after the Owner creates it, saves again as a change to that item', async () => {
    const save = action({ status: 'saved', message: 'Saved. The change applies now.', target: { id: 'new-id', version: 1 } });
    render(<CategoryEditor action={save} templates={[]} />);
    await type('Name', 'Hand-made');
    await click('Save category');
    await waitFor(() => expect(screen.getByText('Saved. The change applies now.')).toHaveFocus());
    await click('Save category');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(sent(save, 1).get('id')).toBe('new-id');
    expect(sent(save, 1).get('expectedVersion')).toBe('1');
  });
});

describe('changing a category', () => {
  it('shows the current values and sends which version they were', async () => {
    const save = action();
    const { container } = render(<CategoryEditor action={save} initial={existing} templates={[]} />);
    expect(screen.getByLabelText('Silver rate per gram (rupees)')).toHaveValue('1200.50');
    expect(screen.getByLabelText('Purity')).toHaveValue('92.5');
    expect(screen.getByLabelText('Purity checked')).toBeChecked();
    expect(group(2).getByLabelText('Percentage')).toHaveValue('2.5');
    expectExplained(container);
    await userEvent.click(screen.getByLabelText('Active'));
    await click('Save category');
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save).get('id')).toBe(existing.id);
    expect(sent(save).get('expectedVersion')).toBe('3');
    expect(sent(save).has('active')).toBe(false);
    expect(sent(save).getAll('lineId')).toEqual(['design', 'waste']);
  });

  it('moves and removes charges, keeping what was typed and the focus', async () => {
    const save = action();
    render(<CategoryEditor action={save} initial={existing} templates={[]} />);
    await userEvent.type(group(2).getByLabelText('Charge name'), ' new');
    await click('Move up charge 2');
    expect(group(1).getByLabelText('Charge name')).toHaveValue('Wastage new');
    expect(screen.getByRole('button', { name: 'Move up charge 1' })).toHaveFocus();
    expect(screen.getByText('Charge moved to position 1.')).toBeInTheDocument();
    await click('Move down charge 1');
    expect(group(2).getByLabelText('Charge name')).toHaveValue('Wastage new');
    await click('Remove charge 1');
    expect(screen.getByRole('button', { name: 'Add a charge' })).toHaveFocus();
    expect(group(1).getByLabelText('Charge name')).toHaveValue('Wastage new');
    await click('Save category');
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save).getAll('lineId')).toEqual(['waste']);
  });

  it('tells a Manager the change was sent for approval and keeps what they typed', async () => {
    const save = action({ status: 'saved', message: 'Sent for approval. Nothing changes until the Owner approves it.' });
    render(<CategoryEditor action={save} initial={existing} templates={[]} />);
    await userEvent.clear(screen.getByLabelText('Name'));
    await type('Name', 'Renamed');
    await click('Save category');
    expect(await screen.findByText(/^Sent for approval/)).toHaveAttribute('role', 'status');
    expect(screen.getByLabelText('Name')).toHaveValue('Renamed');
  });

  it('after a change that applies at once, links to the review of prices that are out of date', async () => {
    render(<CategoryEditor action={action()} initial={existing} templates={[]} reviewLink />);
    expect(screen.queryByRole('link', { name: 'Review the prices' })).not.toBeInTheDocument();
    await click('Save category');
    expect(await screen.findByText('Saved. The change applies now.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review the prices' })).toHaveAttribute('href', '/admin/prices');
    expect(screen.getByText(/Saved prices do not change by themselves/)).toBeInTheDocument();
  });

  it('offers no review link unless asked: a Manager’s change is not in use yet, and practice has no real prices', async () => {
    render(<CategoryEditor action={action()} initial={existing} templates={[]} />);
    await click('Save category');
    expect(await screen.findByText('Saved. The change applies now.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Review the prices' })).not.toBeInTheDocument();
  });

  it('puts a refusal beside its box, announced and focused', async () => {
    const save = action({ status: 'error', message: 'Charge 2: enter a percentage.', field: 'line-waste-value' });
    render(<CategoryEditor action={save} initial={existing} templates={[]} />);
    await click('Save category');
    const box = group(2).getByLabelText('Percentage');
    await waitFor(() => expect(box).toHaveFocus());
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription(/Charge 2: enter a percentage\./);
    expect(screen.getByRole('alert')).toHaveTextContent('Charge 2');
  });

  it('after an out-of-date refusal keeps the typing and the old version, and offers to reload', async () => {
    const save = action({ status: 'error', message: 'This was changed after you opened it. Nothing was saved.', reload: true });
    const view = render(<CategoryEditor action={save} initial={existing} templates={[]} />);
    await userEvent.clear(screen.getByLabelText('Name'));
    await type('Name', 'Mine');
    await click('Save category');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
    // The page may be drawn again with newer values: the form keeps its own.
    view.rerender(<CategoryEditor action={save} initial={{ ...existing, version: 4, ratePaisePerGram: 99900 }} templates={[]} />);
    expect(screen.getByLabelText('Name')).toHaveValue('Mine');
    expect(screen.getByLabelText('Silver rate per gram (rupees)')).toHaveValue('1200.50');
    expect(screen.getByText(/reloading shows the current values and clears what you typed/i)).toBeInTheDocument();
    expect(reloadPage).not.toHaveBeenCalled();
    await click('Save category');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(sent(save, 1).get('expectedVersion')).toBe('3');
    await click('Reload this page');
    expect(reloadPage).toHaveBeenCalled();
    expect(goTo).not.toHaveBeenCalled();
  });
});

describe('changing how a charge is worked out', () => {
  const basis = (number: number) => group(number).getByLabelText('Worked out as');
  const number = (n: number) => group(n).getByLabelText(/^(Amount|Amount \(rupees\)|Rupees per gram|Percentage)$/);

  it.each([
    ['a percentage to a set amount', 2, ['fixed']],
    ['a percentage to rupees per gram', 2, ['per_gram']],
    ['a set amount to a percentage', 1, ['percent']],
    ['a percentage, by way of no choice, to a set amount', 2, ['', 'fixed']],
  ])('clears the number when going from %s', async (_what, line, choices) => {
    render(<CategoryEditor action={action()} initial={existing} templates={[]} />);
    expect(number(line)).not.toHaveValue('');
    for (const choice of choices) await userEvent.selectOptions(basis(line), choice);
    expect(number(line)).toHaveValue('');
    expect(screen.getByText(`The number for charge ${line} was cleared. Enter it again.`)).toBeInTheDocument();
    // The other charge is left alone.
    expect(number(line === 1 ? 2 : 1)).not.toHaveValue('');
  });

  it('keeps the number between the two kinds of rupees, and when going back to the same kind', async () => {
    render(<CategoryEditor action={action()} initial={existing} templates={[]} />);
    await userEvent.selectOptions(basis(1), 'per_gram');
    expect(number(1)).toHaveValue('300');
    await userEvent.selectOptions(basis(1), '');
    await userEvent.selectOptions(basis(1), 'fixed');
    expect(number(1)).toHaveValue('300');
  });

  it('keeps a number typed before anything was chosen', async () => {
    render(<CategoryEditor action={action()} templates={[]} />);
    await click('Add a charge');
    await userEvent.type(number(1), '20');
    await userEvent.selectOptions(basis(1), 'percent');
    expect(number(1)).toHaveValue('20');
  });
});

describe('TemplateEditor', () => {
  it('starts empty and explains every box', async () => {
    const save = action();
    const { container } = render(<TemplateEditor action={save} />);
    expect(screen.getByLabelText('Name')).toHaveValue('');
    await click('Add a charge');
    await userEvent.selectOptions(group(1).getByLabelText('Worked out as'), 'per_gram');
    expect(group(1).getByLabelText('Rupees per gram')).toHaveValue('');
    expectExplained(container);
    expect(screen.queryByLabelText('Template')).not.toBeInTheDocument();
    await click('Save template');
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(sent(save).get('active')).toBe('yes');
  });

  it('shows a saved template', () => {
    render(<TemplateEditor action={action()} initial={{ id: 't1', version: 2, name: 'Usual', active: false, lines: existing.lines }} />);
    expect(screen.getByLabelText('Name')).toHaveValue('Usual');
    expect(screen.getByLabelText('Active')).not.toBeChecked();
  });
});

describe('SettingsForm', () => {
  const settings = { rounding: { stepPaise: 100 as const, mode: 'nearest' as const }, gst: { enabled: false, rateBasisPoints: 300 }, gstNumber: null, version: 0 };

  it('shows the stored settings, explains every box and how GST is added', () => {
    const { container } = render(<SettingsForm action={action()} initial={settings} />);
    expect(screen.getByLabelText('Round prices to a step of')).toHaveValue('100');
    expect(within(screen.getByLabelText('Round prices to a step of')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      '₹1', '₹10', '₹50',
    ]);
    expect(screen.getByLabelText('Charge GST')).not.toBeChecked();
    expect(screen.getByLabelText('GST rate (%)')).toHaveValue('3');
    expect(screen.getByLabelText('GST number')).toHaveValue('');
    expectExplained(container);
    expect(screen.getByText(/GST is added after the price and the total is rounded to the nearest whole rupee/)).toBeInTheDocument();
  });

  it('saves with the version, and the next save uses the new one', async () => {
    const save = action({ status: 'saved', message: 'Saved.', target: { version: 1 } });
    render(<SettingsForm action={save} initial={settings} />);
    await click('Save settings');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    await click('Save settings');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(sent(save, 0).get('expectedVersion')).toBe('0');
    expect(sent(save, 1).get('expectedVersion')).toBe('1');
  });

  it('after saving, links to the review of prices that are out of date', async () => {
    render(<SettingsForm action={action({ status: 'saved', message: 'Saved. The settings apply now.', target: { version: 1 } })} initial={settings} />);
    expect(screen.queryByRole('link', { name: 'Review the prices' })).not.toBeInTheDocument();
    await click('Save settings');
    expect(await screen.findByText('Saved. The settings apply now.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review the prices' })).toHaveAttribute('href', '/admin/prices');
  });

  it('puts a refusal beside the GST number', async () => {
    const save = action({ status: 'error', message: 'Enter your GST number before switching GST on.', field: 'gstNumber' });
    render(<SettingsForm action={save} initial={settings} />);
    await userEvent.click(screen.getByLabelText('Charge GST'));
    await click('Save settings');
    await waitFor(() => expect(screen.getByLabelText('GST number')).toHaveFocus());
    expect(screen.getByLabelText('GST number')).toHaveAccessibleDescription(/before switching GST on/);
    expect(screen.getByLabelText('Charge GST')).toBeChecked();
  });
});
