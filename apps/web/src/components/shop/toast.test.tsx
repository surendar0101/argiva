import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ToastProvider, useToast } from './toast';

function Sayer({ message }: { message: string }) {
  const { say } = useToast();
  return (
    <button type="button" onClick={() => say(message)}>
      Say it
    </button>
  );
}

describe('Toast', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  test('shows a message in a status region and clears it after 2.5 seconds', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <ToastProvider>
        <Sayer message="Added to your bag" />
      </ToastProvider>,
    );
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('');

    await user.click(screen.getByRole('button', { name: 'Say it' }));
    expect(status).toHaveTextContent('Added to your bag');

    act(() => void vi.advanceTimersByTime(2400));
    expect(status).toHaveTextContent('Added to your bag');
    act(() => void vi.advanceTimersByTime(200));
    expect(status).toHaveTextContent('');
  });

  test('a newer message restarts the timer', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <ToastProvider>
        <Sayer message="Saved" />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Say it' }));
    act(() => void vi.advanceTimersByTime(2000));
    await user.click(screen.getByRole('button', { name: 'Say it' }));
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    act(() => void vi.advanceTimersByTime(600));
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  test('useToast outside the provider is a plain no-op', async () => {
    const user = userEvent.setup();
    render(<Sayer message="Nobody hears this" />);
    await user.click(screen.getByRole('button', { name: 'Say it' }));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
