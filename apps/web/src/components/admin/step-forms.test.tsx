import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChangePasswordForm } from './change-password-form';
import { CodeForm } from './code-form';
import { EnrolForm } from './enrol-form';
import type { EnrolState, FormState } from './form-state';

afterEach(cleanup);

describe('CodeForm', () => {
  it('sends the code and links a refusal to the field, announced and focused', async () => {
    const action = vi.fn<(data: FormData) => Promise<FormState>>().mockResolvedValue({ status: 'error', message: 'That code is not right.', field: 'code' });
    render(<CodeForm action={action} />);
    const field = screen.getByLabelText('6-digit code');
    expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    await userEvent.type(field, '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('That code is not right.'));
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/That code is not right\./);
    const data = action.mock.calls[0]![0];
    expect(Object.fromEntries(data)).toEqual({ method: 'authenticator', code: '123456' });
    expect(action.mock.calls[0]).toHaveLength(1);
  });

  it('offers a backup code instead, and never to trust this device', async () => {
    const action = vi.fn<(data: FormData) => Promise<FormState>>().mockResolvedValue({ status: 'idle' });
    render(<CodeForm action={action} />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use a backup code instead' }));
    await userEvent.type(screen.getByLabelText('Backup code'), 'abcde-12345');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(Object.fromEntries(action.mock.calls[0]![0])).toEqual({ method: 'backup', code: 'abcde-12345' });
    expect(screen.getByRole('button', { name: 'Use the code from your app instead' })).toBeInTheDocument();
  });
});

describe('EnrolForm', () => {
  const started: EnrolState = {
    status: 'started',
    qr: { size: 10, path: 'M4 4h1v1h-1z' },
    manualKey: 'ABCDEFGHIJKLMNOP',
    backupCodes: Array.from({ length: 10 }, (_, i) => `code${i}-xxxxx`),
  };

  it('asks for the password, then shows the picture, the key and the ten backup codes', async () => {
    const start = vi.fn<(data: FormData) => Promise<EnrolState>>().mockResolvedValue(started);
    const confirm = vi.fn<(data: FormData) => Promise<FormState>>().mockResolvedValue({ status: 'error', message: 'That code is not right.', field: 'code' });
    const { container } = render(<EnrolForm startAction={start} confirmAction={confirm} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Your password'), 'a long password');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

    const picture = await screen.findByRole('img', { name: /QR code/ });
    expect(picture.querySelector('path')).toHaveAttribute('d', 'M4 4h1v1h-1z');
    expect(screen.getByText('ABCD EFGH IJKL MNOP')).toBeInTheDocument();
    for (const code of started.status === 'started' ? started.backupCodes : []) expect(screen.getByText(code)).toBeInTheDocument();
    expect(container.querySelector('a[href^="otpauth"]')).toBeNull();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Add ARGIVA to your app' })).toHaveFocus());

    await userEvent.click(screen.getByRole('checkbox', { name: 'I have saved my backup codes' }));
    await userEvent.type(screen.getByLabelText('6-digit code'), '000000');
    await userEvent.click(screen.getByRole('button', { name: 'Finish set-up' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('That code is not right.'));
    // The codes stay on screen after a wrong code, and nothing secret goes back to the server.
    expect(screen.getByText('ABCD EFGH IJKL MNOP')).toBeInTheDocument();
    expect(Object.fromEntries(confirm.mock.calls[0]![0])).toEqual({ saved: 'yes', code: '000000' });
    expect(confirm.mock.calls[0]).toHaveLength(1);
  });

  it('tells people what to do if a set-up stops working', () => {
    render(<EnrolForm startAction={vi.fn()} confirmAction={vi.fn()} />);
    expect(screen.getByText(/ask the Owner to reset/i)).toBeInTheDocument();
  });
});

describe('ChangePasswordForm', () => {
  it('links each refusal to its field', async () => {
    const action = vi.fn<(data: FormData) => Promise<FormState>>().mockResolvedValue({ status: 'error', message: 'The two new passwords are not the same.', field: 'confirmPassword' });
    render(<ChangePasswordForm action={action} />);
    expect(screen.getByLabelText('Temporary password')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByLabelText('New password')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription('At least 12 characters.');
    await userEvent.type(screen.getByLabelText('Temporary password'), 'temp');
    await userEvent.type(screen.getByLabelText('New password'), 'one');
    await userEvent.type(screen.getByLabelText('New password again'), 'two');
    await userEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    const repeat = screen.getByLabelText('New password again');
    await waitFor(() => expect(repeat).toHaveFocus());
    expect(repeat).toHaveAccessibleDescription('The two new passwords are not the same.');
    // Typed passwords are not wiped by a refusal.
    expect(screen.getByLabelText('Temporary password')).toHaveValue('temp');
  });
});
