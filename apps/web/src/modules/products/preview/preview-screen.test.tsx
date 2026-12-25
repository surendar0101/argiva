import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckAnswer, Facts } from './facts';
import { PreviewScreen } from './preview-screen';

const facts = (over: Partial<Facts> = {}): Facts => ({
  state: 'draft',
  customersSee: false,
  missing: [],
  blockers: [],
  hasWaiting: false,
  samplesLeftOut: false,
  ...over,
});

const check = vi.fn<() => Promise<CheckAnswer>>();
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

function draw(over: Partial<Facts> = {}, initial: { view: 'page' | 'list'; waiting: boolean } = { view: 'page', waiting: false }) {
  check.mockResolvedValue({ status: 'ok', facts: facts(over) });
  return render(
    <PreviewScreen
      first={facts(over)}
      initial={initial}
      frameSrc={(view, waiting) => `/f?view=${view}&waiting=${waiting ? 1 : 0}`}
      check={check}
      productHref="/admin/products/abc"
    />,
  );
}
const frame = () => screen.queryByTitle<HTMLIFrameElement>('The shop page in this preview');
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const visibility = async (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  fireEvent(document, new Event('visibilitychange'));
  await settle();
};
const online = async (on: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
  fireEvent(window, new Event(on ? 'online' : 'offline'));
  await settle();
};
const fromFrame = (data: unknown, source: unknown = frame()!.contentWindow) =>
  act(() => void window.dispatchEvent(new MessageEvent('message', { data, source: source as Window, origin: window.location.origin })));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-24T05:12:00Z'));
  check.mockReset();
  sessionStorage.clear();
});
afterEach(() => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
  cleanup();
  vi.useRealTimers();
});

describe('the band and its tools', () => {
  it('has the message and Close preview, and no way to publish, approve or dismiss', () => {
    draw({ missing: ['photo'] });
    expect(screen.getByText('Preview. Customers cannot see this yet. Missing: photo.')).toBeTruthy();
    expect(button('Close preview')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /publish|approve|dismiss|hide/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Waiting prices' })).toBeNull();
  });

  it('switches between the page and the list, asking again whether the sign-in still holds', async () => {
    draw();
    expect(frame()!.getAttribute('src')).toBe('/f?view=page&waiting=0');
    fireEvent.click(button('In a list'));
    await settle();
    expect(frame()!.getAttribute('src')).toBe('/f?view=list&waiting=0');
    expect(button('In a list').getAttribute('aria-pressed')).toBe('true');
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('opens on Computer and keeps Phone for the tab', () => {
    draw();
    expect(button('Computer').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Phone'));
    expect(frame()!.getAttribute('data-size')).toBe('phone');
    cleanup();
    draw();
    expect(button('Phone').getAttribute('aria-pressed')).toBe('true');
  });

  it('offers waiting prices off at first, and says so when they are on', async () => {
    draw({ hasWaiting: true });
    const toggle = button('Waiting prices');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    await settle();
    expect(screen.getByText('Preview with waiting prices. Customers do not see these.')).toBeTruthy();
    expect(frame()!.getAttribute('src')).toBe('/f?view=page&waiting=1');
  });

  it('never shows waiting prices that are not there, whatever the address asked', () => {
    draw({}, { view: 'page', waiting: true });
    expect(frame()!.getAttribute('src')).toBe('/f?view=page&waiting=0');
  });

  it('says in the status line that sample photos are left out', () => {
    draw({ samplesLeftOut: true });
    expect(screen.getByRole('status').textContent).toBe('Sample photos are not shown to customers.');
  });

  it('shows what was tapped in the frame for 4 seconds, and listens to the frame only', async () => {
    draw();
    fromFrame({ type: 'argiva-preview-say', message: 'Links are off in a preview.' }, window);
    expect(screen.getByRole('status').textContent).toBe('');
    fromFrame({ type: 'argiva-preview-say', message: 'Links are off in a preview.' });
    expect(screen.getByRole('status').textContent).toBe('Links are off in a preview.');
    await act(async () => void (await vi.advanceTimersByTimeAsync(4000)));
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

describe('the states', () => {
  it('shows grey blocks while the page loads, and says so after 8 seconds', async () => {
    draw();
    expect(screen.getByTestId('preview-loading')).toBeTruthy();
    expect(screen.queryByText('Still loading…')).toBeNull();
    await act(async () => void (await vi.advanceTimersByTimeAsync(8000)));
    expect(screen.getByText('Still loading…')).toBeTruthy();
    fireEvent.load(frame()!);
    expect(screen.queryByTestId('preview-loading')).toBeNull();
  });

  it('refreshes only when the person comes back to the tab, keeping the frame and the tools', async () => {
    draw({ missing: ['photo'] });
    await visibility('hidden');
    fireEvent(window, new Event('focus'));
    await settle();
    expect(check).not.toHaveBeenCalled();
    const before = frame()!;
    const told = vi.spyOn(before.contentWindow!, 'postMessage');
    check.mockResolvedValue({ status: 'ok', facts: facts({ state: 'published', customersSee: true }) });
    await visibility('visible');
    expect(frame()).toBe(before);
    expect(told).toHaveBeenCalledWith({ type: 'argiva-preview-refresh' }, window.location.origin);
    expect(screen.getByText('Preview. This product is live: customers see this page now.')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Updated 10:42.');
  });

  it('changes the message when the product was archived meanwhile, and the page stays', async () => {
    draw();
    check.mockResolvedValue({ status: 'ok', facts: facts({ state: 'archived' }) });
    await visibility('visible');
    expect(screen.getByText('Preview. This product is archived. Customers cannot see it.')).toBeTruthy();
    expect(frame()).toBeTruthy();
  });

  it('turns waiting prices off and away when the price was decided meanwhile', async () => {
    draw({ hasWaiting: true }, { view: 'page', waiting: true });
    check.mockResolvedValue({ status: 'ok', facts: facts() });
    await visibility('visible');
    expect(screen.queryByRole('button', { name: 'Waiting prices' })).toBeNull();
    expect(frame()!.getAttribute('src')).toBe('/f?view=page&waiting=0');
    // The request may only be out of date, so it never says that nothing is waiting.
    expect(screen.getByRole('status').textContent).toBe('Showing approved prices now.');
  });

  it('keeps the page offline, says from when, and turns off what needs the server', async () => {
    draw({ hasWaiting: true });
    await online(false);
    expect(screen.getByRole('status').textContent).toBe('Offline. This is from 10:42.');
    expect(frame()).toBeTruthy();
    expect(button('In a list').disabled).toBe(true);
    expect(button('Waiting prices').disabled).toBe(true);
    expect(button('Phone').disabled).toBe(false);
    await online(true);
    expect(button('In a list').disabled).toBe(false);
    expect(check).toHaveBeenCalled();
  });

  it('clears the page when the sign-in ended, and brings it back after signing in', async () => {
    draw();
    check.mockResolvedValue({ status: 'signed_out' });
    fireEvent.click(button('In a list'));
    await settle();
    expect(frame()).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('You are signed out');
    const link = screen.getByRole('link', { name: 'Sign in' });
    expect([link.getAttribute('href'), link.getAttribute('target')]).toEqual(['/admin/sign-in', '_blank']);
    check.mockResolvedValue({ status: 'ok', facts: facts() });
    fireEvent(window, new Event('focus'));
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(frame()!.getAttribute('src')).toBe('/f?view=list&waiting=0');
  });

  it.each([
    ['forbidden', 'You do not have permission to do this.', 'Back to Today'],
    ['not_found', 'This product can’t be found.', 'Close preview'],
  ] as const)('%s clears the page', async (status, words, way) => {
    draw();
    check.mockResolvedValue({ status });
    await visibility('visible');
    expect(frame()).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain(words);
    expect(screen.getAllByRole(status === 'forbidden' ? 'link' : 'button', { name: way }).length).toBeGreaterThan(0);
  });

  it('keeps the page and offers another try when the check cannot be made', async () => {
    draw();
    check.mockRejectedValue(new Error('down'));
    await visibility('visible');
    expect(frame()).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Could not load the preview.');
    check.mockResolvedValue({ status: 'ok', facts: facts() });
    fireEvent.click(button('Try again'));
    await settle();
    expect(screen.getByRole('status').textContent).toBe('Updated 10:42.');
  });

  it('closes the tab, or goes to the product when the browser will not', async () => {
    draw();
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, origin: window.location.origin, assign });
    fireEvent.click(button('Close preview'));
    expect(close).toHaveBeenCalled();
    await act(async () => void (await vi.advanceTimersByTimeAsync(300)));
    expect(assign).toHaveBeenCalledWith('/admin/products/abc');
    vi.unstubAllGlobals();
    close.mockRestore();
  });
});
