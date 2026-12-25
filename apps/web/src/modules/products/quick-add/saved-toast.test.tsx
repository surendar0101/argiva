import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../lib/refusal-messages';
import { clearSaved, SavedToast, saySaved, undoOfPublish } from './saved-toast';

const unpublish = vi.fn();
const mayStillSave = vi.fn();

function shown() {
  render(<SavedToast space="real" />);
  act(() => saySaved({ space: 'real', words: 'Published Ring.', href: '/p1', undo: undoOfPublish({ space: 'real', unpublish, mayStillSave }, { id: 'p1', name: 'Ring', href: '/p1', version: 5 }) }));
}
const undo = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await act(() => vi.advanceTimersByTimeAsync(0));
};

describe('what Quick add says on the list', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    unpublish.mockReset().mockResolvedValue({ status: 'saved', message: 'ok' });
    mayStillSave.mockReset().mockResolvedValue(null);
  });
  afterEach(() => {
    cleanup();
    clearSaved();
    vi.useRealTimers();
  });

  it('goes after 10 seconds, but not while it has the focus', () => {
    shown();
    act(() => screen.getByRole('button', { name: 'Undo' }).focus());
    act(() => void vi.advanceTimersByTime(20_000));
    expect(screen.getByText('Published Ring.')).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: 'Undo' }).blur());
    act(() => void vi.advanceTimersByTime(10_000));
    expect(screen.queryByText('Published Ring.')).toBeNull();
  });

  it('Undo takes it off sale, at the version Publish left', async () => {
    shown();
    await undo();
    const sent = unpublish.mock.calls[0]![0] as FormData;
    expect([sent.get('id'), sent.get('expectedVersion')]).toEqual(['p1', '5']);
    expect(screen.getByText('Ring is a draft again.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/p1');
  });

  it.each([
    ['real', 'practice'],
    ['practice', 'real'],
  ] as const)('what was said on %s is not shown on %s, and its Undo stays its own', (said, other) => {
    act(() => saySaved({ space: said, words: 'Published Ring.', href: '/p1', undo: () => {} }));
    const there = render(<SavedToast space={other} />);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    there.unmount();
    render(<SavedToast space={said} />);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('a message that no list showed does not live on', () => {
    act(() => saySaved({ space: 'real', words: 'Published Ring.', href: '/p1' }));
    act(() => void vi.advanceTimersByTime(31_000));
    render(<SavedToast space="real" />);
    expect(screen.queryByText('Published Ring.')).toBeNull();
  });

  it('two taps send it once', async () => {
    let answer: (value: unknown) => void = () => {};
    unpublish.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    shown();
    await undo();
    await undo();
    expect(unpublish).toHaveBeenCalledTimes(1);
    answer({ status: 'saved', message: 'ok' });
    await act(() => vi.advanceTimersByTimeAsync(0));
  });

  it('signed out: says so, sends nothing, and Undo stays', async () => {
    mayStillSave.mockResolvedValue({ ok: false, reason: 'signed_out', message: 'You are signed out.' });
    shown();
    await undo();
    expect(unpublish).not.toHaveBeenCalled();
    expect(screen.getByText('You are signed out.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('a refusal that no second try can change takes Undo away; a passing one keeps it', async () => {
    unpublish.mockResolvedValueOnce({ status: 'error', message: MESSAGES.unavailable });
    shown();
    await undo();
    expect(screen.getByText(MESSAGES.unavailable)).toBeInTheDocument();
    unpublish.mockResolvedValueOnce({ status: 'error', message: 'Changed meanwhile.', reload: true });
    await undo();
    expect(screen.getByText('Changed meanwhile.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('no answer: says to look, and does not guess', async () => {
    unpublish.mockRejectedValue(new Error('offline'));
    shown();
    await undo();
    expect(screen.getByText('No answer came. Open Ring to see how it is now.')).toBeInTheDocument();
  });
});
