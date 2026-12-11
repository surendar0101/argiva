import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PricingFormState } from './form-state';
import { WhatsappForm } from './whatsapp-form';

vi.mock('./navigate', () => ({ goTo: vi.fn(), reloadPage: vi.fn() }));

type Action = (data: FormData) => Promise<PricingFormState>;
const action = (state: PricingFormState = { status: 'saved', message: 'Saved.', target: { version: 1 } }) => vi.fn<Action>().mockResolvedValue(state);
const sent = (spy: ReturnType<typeof action>, call = 0) => spy.mock.calls[call]![0];
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save WhatsApp setting' }));
const off = { enabled: false, number: '', version: 0 };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('WhatsappForm', () => {
  it('is titled Ask on WhatsApp, with a Yes / No choice and a number, each explained', () => {
    render(<WhatsappForm action={action()} initial={off} />);
    expect(screen.getByRole('heading', { name: 'Ask on WhatsApp' })).toBeInTheDocument();
    const choice = screen.getByLabelText('Show it in the shop');
    expect(choice).toHaveValue('no');
    expect([...(choice as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['Yes', 'No']);
    expect(choice).toHaveAccessibleDescription(/\S/);
    const number = screen.getByLabelText('WhatsApp number');
    expect(number).toHaveValue('');
    expect(number).toHaveAccessibleDescription('Customers see this number.');
  });

  it('shows what is saved', () => {
    render(<WhatsappForm action={action()} initial={{ enabled: true, number: '+919876543210', version: 4 }} />);
    expect(screen.getByLabelText('Show it in the shop')).toHaveValue('yes');
    expect(screen.getByLabelText('WhatsApp number')).toHaveValue('+919876543210');
  });

  it('sends the choice, the number and the version, then the new version', async () => {
    const answer = action();
    render(<WhatsappForm action={answer} initial={off} />);
    await userEvent.selectOptions(screen.getByLabelText('Show it in the shop'), 'yes');
    await userEvent.type(screen.getByLabelText('WhatsApp number'), '98765 43210');
    await save();
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(sent(answer).get('whatsappEnabled')).toBe('yes');
    expect(sent(answer).get('whatsappNumber')).toBe('98765 43210');
    expect(sent(answer).get('expectedVersion')).toBe('0');
    await save();
    await waitFor(() => expect(answer).toHaveBeenCalledTimes(2));
    expect(sent(answer, 1).get('expectedVersion')).toBe('1');
  });

  it('puts a refusal beside the number, and keeps what was typed', async () => {
    const answer = action({ status: 'error', message: 'Enter the WhatsApp number first.', field: 'whatsappNumber' });
    render(<WhatsappForm action={answer} initial={off} />);
    await userEvent.selectOptions(screen.getByLabelText('Show it in the shop'), 'yes');
    await save();
    await waitFor(() => expect(screen.getByLabelText('WhatsApp number')).toHaveFocus());
    expect(screen.getByLabelText('WhatsApp number')).toHaveAccessibleDescription(/Enter the WhatsApp number first\./);
    expect(screen.getByLabelText('Show it in the shop')).toHaveValue('yes');
  });
});
