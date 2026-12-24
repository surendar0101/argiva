import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveEngine } from '../saves/engine';
import { PreviewButton } from './preview-button';

const page = { unsaved: 0, offline: false };
const listeners = new Set<() => void>();
let arrive: () => void;
const engine = {
  idle: vi.fn(() => new Promise<void>((resolve) => (arrive = resolve))),
  retry: vi.fn(),
  page: () => page,
};
vi.mock('../saves/use-field', () => ({
  useSaves: () => engine as unknown as SaveEngine,
  useSavePage: () => ({ ...page }),
}));

const tab = () => {
  const one = {
    closed: false,
    location: { href: 'about:blank', replace: vi.fn() },
    document: { title: '', body: { textContent: '' } },
    focus: vi.fn(),
    close: vi.fn(() => {
      one.closed = true;
    }),
  };
  return one;
};
let opened: ReturnType<typeof tab>;
const open = vi.fn();
const button = () => screen.getByRole<HTMLButtonElement>('button', { name: /^(Preview|Saving…)$/ });
const answered = () => act(() => Promise.resolve(arrive()));

beforeEach(() => {
  Object.assign(page, { unsaved: 0, offline: false });
  opened = tab();
  open.mockReset().mockImplementation(() => opened);
  vi.stubGlobal('open', open);
  engine.idle.mockClear();
  engine.retry.mockClear();
  listeners.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const draw = () => render(<PreviewButton href="/admin/preview/products/abc" />);

describe('Preview', () => {
  it('opens one reused tab inside the tap, and sends it on when the save has answered', async () => {
    draw();
    fireEvent.click(button());
    expect(open).toHaveBeenCalledWith('', 'argiva-preview');
    expect(opened.location.replace).not.toHaveBeenCalled();
    expect(button().textContent).toBe('Saving…');
    expect(opened.document.body.textContent).toBe('Saving…');
    await answered();
    expect(opened.location.replace).toHaveBeenCalledWith('/admin/preview/products/abc');
    expect(opened.focus).toHaveBeenCalled();
    expect(button().textContent).toBe('Preview');
  });

  it('does not open when the save failed, and offers another try or what is saved', async () => {
    draw();
    page.unsaved = 1;
    fireEvent.click(button());
    await answered();
    expect(opened.location.replace).not.toHaveBeenCalled();
    expect(opened.close).toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Could not save.');
    expect(document.activeElement).toBe(button());

    opened = tab();
    fireEvent.click(screen.getByRole('button', { name: 'Preview the last saved version' }));
    expect(opened.location.replace).toHaveBeenCalledWith('/admin/preview/products/abc');
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(button());
    await answered();
    opened = tab();
    page.unsaved = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(engine.retry).toHaveBeenCalled();
    await answered();
    expect(opened.location.replace).toHaveBeenCalled();
  });

  it('leaves a tab that already holds a preview when the save failed', async () => {
    opened.location.href = 'https://shop.test/admin/preview/products/abc';
    draw();
    page.unsaved = 1;
    fireEvent.click(button());
    await answered();
    expect(opened.close).not.toHaveBeenCalled();
    expect(opened.document.body.textContent).toBe('');
  });

  it('gives a plain link when the browser opened no tab', async () => {
    open.mockReturnValue(null);
    draw();
    fireEvent.click(button());
    await answered();
    const link = screen.getByRole('link', { name: 'Open the preview' });
    expect([link.getAttribute('href'), link.getAttribute('target')]).toEqual(['/admin/preview/products/abc', 'argiva-preview']);
  });

  it('needs a connection', () => {
    page.offline = true;
    draw();
    expect(button().disabled).toBe(true);
    expect(screen.getByText('Needs a connection')).toBeTruthy();
  });

  it('takes the focus back when the preview is closed', async () => {
    vi.useFakeTimers();
    draw();
    fireEvent.click(button());
    await answered();
    (document.activeElement as HTMLElement | null)?.blur();
    opened.closed = true;
    await act(async () => void (await vi.advanceTimersByTimeAsync(600)));
    expect(document.activeElement).toBe(button());
  });
});
