import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmSheet } from './confirm-sheet';

afterEach(cleanup);

const show = (over: Partial<Parameters<typeof ConfirmSheet>[0]> = {}) => {
  const onConfirm = vi.fn<(token: string) => Promise<string | void>>(() => new Promise(() => {}));
  const onClose = vi.fn();
  render(<ConfirmSheet title="Publish 38 prices?" lines={['38 prices go up.']} action="Publish 38 prices" onConfirm={onConfirm} onClose={onClose} {...over} />);
  return { onConfirm, onClose };
};
const tap = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
    await Promise.resolve();
  });
};

describe('ConfirmSheet', () => {
  it('shows the title, the lines and the action', () => {
    show();
    expect(screen.getByRole('dialog', { name: 'Publish 38 prices?' })).toBeInTheDocument();
    expect(screen.getByText('38 prices go up.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish 38 prices' })).toBeEnabled();
  });

  it('reads Publishing and is disabled from the first tap', async () => {
    show();
    await tap('Publish 38 prices');
    expect(screen.getByRole('button', { name: 'Publishing…' })).toBeDisabled();
  });

  it('a second tap does not call twice', async () => {
    const { onConfirm } = show();
    const button = screen.getByRole('button', { name: 'Publish 38 prices' });
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
      await Promise.resolve();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0]![0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('says what went wrong and retries with the same token', async () => {
    const onConfirm = vi.fn<(token: string) => Promise<string | void>>().mockResolvedValueOnce('Try later.').mockRejectedValueOnce(new Error('x'));
    show({ onConfirm });
    await tap('Publish 38 prices');
    expect(screen.getByRole('alert')).toHaveTextContent('Try later.');
    await tap('Publish 38 prices');
    expect(screen.getByRole('alert')).toHaveTextContent('Could not send. Try again.');
    expect(onConfirm.mock.calls[1]![0]).toBe(onConfirm.mock.calls[0]![0]);
  });

  it('cannot be closed while publishing, and says so to a screen reader', async () => {
    const { onClose } = show();
    await tap('Publish 38 prices');
    expect(screen.getByRole('status')).toHaveTextContent('Publishing…');
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
    const dialog = screen.getByRole<HTMLDialogElement>('dialog');
    await act(async () => {
      dialog.close();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(dialog.open).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('says why it cannot publish', () => {
    show({ reason: 'Needs a connection.' });
    expect(screen.getByText('Needs a connection.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish 38 prices' })).toBeDisabled();
  });
});
