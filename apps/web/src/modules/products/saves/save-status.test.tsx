import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PageSnapshot } from './engine';
import { SaveStatus, statusLine } from './save-status';
import { device, saved } from './test-kit';
import { SaveProvider, useField } from './use-field';

afterEach(cleanup);

const page = (over: Partial<PageSnapshot> = {}): PageSnapshot => ({
  unsaved: 0,
  notSaved: 0,
  saving: null,
  offline: false,
  signedOut: false,
  moved: null,
  gone: false,
  keptOnDevice: true,
  savedAt: null,
  actionVersion: 1,
  outOfDate: false,
  others: [],
  elsewhere: [],
  ...over,
});

describe('the words of the status line', () => {
  it.each([
    [{}, 'All changes saved'],
    [{ saving: 'saving' as const }, 'Saving…'],
    [{ saving: 'slow' as const }, 'Still saving…'],
    [{ notSaved: 1, unsaved: 1 }, '1 change not saved'],
    [{ notSaved: 2, unsaved: 2 }, '2 changes not saved'],
    [{ offline: true }, 'You are offline. Changes are kept on this phone and saved when you are back.'],
    [{ offline: true, keptOnDevice: false }, 'You are offline. Changes are not kept on this device. Keep this page open.'],
    [{ keptOnDevice: false }, 'All changes saved. Changes are not kept on this device.'],
    [{ signedOut: true, unsaved: 3 }, 'Your sign-in ended. Your 3 changes are kept.'],
    [{ signedOut: true, unsaved: 1 }, 'Your sign-in ended. Your 1 change is kept.'],
    [
      { moved: { state: 'archived' as const, by: 'Asha', at: '2026-12-24T05:11:00.000Z' }, unsaved: 2 },
      'Asha archived this at 10:41 am. Your 2 changes are kept on this page.',
    ],
    [
      { moved: { state: 'published' as const, by: null, at: null }, unsaved: 1 },
      'This was published. Your 1 change is kept on this page.',
    ],
    [{ gone: true }, 'You are no longer signed in as the same person. Reload this page.'],
  ])('%o', (over, words) => {
    expect(statusLine(page(over))).toBe(words);
  });
});

function Name() {
  const name = useField('name');
  return <input aria-label="Name" value={name.value as string} onChange={(event) => name.set(event.target.value)} onBlur={name.blur} />;
}

describe('the page', () => {
  const draw = (d: ReturnType<typeof device>) =>
    render(
      <StrictMode>
        <SaveProvider create={() => d.engine()}>
          <Name />
          <SaveStatus />
        </SaveProvider>
      </StrictMode>,
    );

  it('saves what is typed and says so on one status line', async () => {
    const d = device();
    draw(d);
    await act(d.clock.settle);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Band' } });
    expect(screen.getByLabelText('Name')).toHaveValue('Band');
    fireEvent.blur(screen.getByLabelText('Name'));
    await act(() => d.clock.advance(400));
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
    await act(async () => {
      d.server.answer(saved());
      await d.clock.settle();
    });
    expect(screen.getByRole('status')).toHaveTextContent('All changes saved');
  });

  it.each(['pagehide', 'visibilitychange'])('sends what is waiting at once on %s', async (name) => {
    const d = device();
    draw(d);
    await act(d.clock.settle);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Band' } });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    act(() => void (name === 'pagehide' ? window : document).dispatchEvent(new Event(name)));
    delete (document as { visibilityState?: string }).visibilityState;
    expect(d.server.values()).toEqual(['Band']);
  });

  it('leaves nothing listening when it closes', async () => {
    const d = device();
    const drawn = draw(d);
    await act(d.clock.settle);
    drawn.unmount();
    expect(d.online.listening() + d.identity.listening()).toBe(0);
  });
});
