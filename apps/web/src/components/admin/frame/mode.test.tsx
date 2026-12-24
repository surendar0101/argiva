import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { runInNewContext } from 'node:vm';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminLook } from './admin-look';
import { ModeControl } from './mode-control';
import { MODE_SCRIPT } from './mode-script';
import { MODE_KEY, readModeChoice, resolveMode, saveModeChoice } from './mode';

const path = vi.hoisted(() => ({ current: '/admin' }));
vi.mock('next/navigation', () => ({ usePathname: () => path.current }));

/** The device's light or dark setting, which a test can change. */
function device(dark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: dark,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', () => query);
  const change = (next: boolean) =>
    act(() => {
      query.matches = next;
      listeners.forEach((listener) => listener());
    });
  return Object.assign(change, { listeners });
}

const blocked = () => {
  throw new DOMException('blocked', 'SecurityError');
};

const wrapper = () => document.querySelector('[data-admin-mode]');
const show = () =>
  render(
    <AdminLook>
      <ModeControl />
    </AdminLook>,
  );
const radio = (name: string) => screen.getByRole('radio', { name });

beforeEach(() => {
  saveModeChoice('system'); // forgets a choice that blocked storage left unsaved
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('readModeChoice', () => {
  it.each(['light', 'dark', 'system'])('reads %s', (value) => {
    expect(readModeChoice({ getItem: () => value })).toBe(value);
  });

  it('asks for the admin key', () => {
    const getItem = vi.fn(() => null);
    readModeChoice({ getItem });
    expect(getItem).toHaveBeenCalledWith('argiva.admin.mode');
  });

  it.each([null, 'purple', '', 'Dark'])('takes %j as system', (value) => {
    expect(readModeChoice({ getItem: () => value })).toBe('system');
  });

  it('takes storage that throws, or none at all, as system', () => {
    expect(readModeChoice({ getItem: blocked })).toBe('system');
    expect(readModeChoice(null)).toBe('system');
  });
});

describe('resolveMode', () => {
  it.each([
    ['light', true, 'light'],
    ['light', false, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
    ['system', true, 'dark'],
    ['system', false, 'light'],
  ] as const)('%s on a device with dark=%s is %s', (choice, dark, mode) => {
    expect(resolveMode(choice, dark)).toBe(mode);
  });
});

describe('the inline script', () => {
  /** Runs the script as the browser does, as the first child of the wrapper. */
  const run = () => {
    const parent = document.createElement('div');
    parent.setAttribute('data-admin-mode', 'light');
    const script = document.createElement('script');
    parent.append(script);
    runInNewContext(MODE_SCRIPT, { document: { currentScript: script }, localStorage, matchMedia: (query: string) => window.matchMedia(query) });
    return parent.getAttribute('data-admin-mode');
  };

  it.each(['light', 'dark', 'system', 'purple', null])('agrees with resolveMode for %j', (stored) => {
    for (const dark of [true, false]) {
      localStorage.clear();
      if (stored) localStorage.setItem(MODE_KEY, stored);
      device(dark);
      expect(run()).toBe(resolveMode(readModeChoice(localStorage), dark));
      vi.restoreAllMocks();
    }
  });

  it('follows the device when storage is blocked', () => {
    device(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    expect(run()).toBe('dark');
  });

  it('comes first in the wrapper, which is light where scripts are off', () => {
    vi.stubGlobal('window', undefined); // as on the server
    const html = renderToString(<AdminLook>page</AdminLook>);
    expect(html).toMatch(/^<div[^>]*data-admin-mode="light"[^>]*><script type="text\/javascript">/);
  });
});

describe('the wrapper and the control', () => {
  it('offers Light, Dark and System under "Screen", with System chosen at first', () => {
    device(false);
    show();
    expect(screen.getByRole('group', { name: 'Screen' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(radio('System')).toBeChecked();
    expect(wrapper()).toHaveAttribute('data-admin-mode', 'light');
  });

  it('choosing Dark sets the wrapper and storage', async () => {
    device(false);
    show();
    await userEvent.click(radio('Dark'));
    expect(wrapper()).toHaveAttribute('data-admin-mode', 'dark');
    expect(localStorage.getItem(MODE_KEY)).toBe('dark');
    expect(radio('Dark')).toBeChecked();
  });

  it('starts from the stored choice', () => {
    localStorage.setItem(MODE_KEY, 'dark');
    device(false);
    show();
    expect(wrapper()).toHaveAttribute('data-admin-mode', 'dark');
    expect(radio('Dark')).toBeChecked();
  });

  it('with System follows a device change at once, and with Light ignores it', async () => {
    const change = device(false);
    show();
    change(true);
    expect(wrapper()).toHaveAttribute('data-admin-mode', 'dark');
    change(false);
    expect(wrapper()).toHaveAttribute('data-admin-mode', 'light');
    await userEvent.click(radio('Light'));
    change(true);
    expect(wrapper()).toHaveAttribute('data-admin-mode', 'light');
  });

  it('turns transitions off while switching, then on again', async () => {
    device(false);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    show();
    expect(wrapper()).not.toHaveAttribute('data-admin-switching');
    await userEvent.click(radio('Dark'));
    expect(wrapper()).toHaveAttribute('data-admin-switching');
    while (frames.length) frames.shift()!(0);
    expect(wrapper()).not.toHaveAttribute('data-admin-switching');
  });

  it('still switches when storage is blocked, with no error', async () => {
    device(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    show();
    expect(wrapper()).toHaveAttribute('data-admin-mode', 'dark');
    expect(radio('System')).toBeChecked();
    await userEvent.click(radio('Light'));
    expect(wrapper()).toHaveAttribute('data-admin-mode', 'light');
    expect(radio('Light')).toBeChecked();
  });
});

/** What another tab does: it writes to storage, and this window is told. */
const otherTab = (value: string) =>
  act(() => {
    localStorage.setItem(MODE_KEY, value);
    window.dispatchEvent(new StorageEvent('storage', { key: MODE_KEY, newValue: value }));
  });

describe('other tabs and leaving the admin', () => {
  it('follows a choice made in another tab', () => {
    device(false);
    show();
    otherTab('dark');
    expect(wrapper()).toHaveAttribute('data-admin-mode', 'dark');
    expect(radio('Dark')).toBeChecked();
  });

  it('stops listening to the device and to storage once gone', () => {
    const change = device(false);
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const view = show();
    const element = wrapper()!;
    view.unmount();
    expect(change.listeners.size).toBe(0);
    const storage = (calls: unknown[][]) => calls.filter(([type]) => type === 'storage').map(([, listener]) => listener);
    expect(storage(added.mock.calls)).not.toHaveLength(0);
    expect(storage(removed.mock.calls)).toEqual(expect.arrayContaining(storage(added.mock.calls)));
    otherTab('dark');
    expect(element).toHaveAttribute('data-admin-mode', 'light');
  });
});

describe("the browser's own colour", () => {
  // Stand-ins for the admin's surface in each mode, which admin.css sets in the browser.
  const SURFACE = { light: 'rgb(1, 2, 3)', dark: 'rgb(4, 5, 6)' };
  const metas = () => [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) => meta.getAttribute('content'));
  let style: HTMLStyleElement;

  beforeEach(() => {
    style = document.createElement('style');
    style.textContent = `[data-admin-mode='light'] { --admin-surface: ${SURFACE.light}; } [data-admin-mode='dark'] { --admin-surface: ${SURFACE.dark}; }`;
    document.head.append(style);
  });
  afterEach(() => style.remove());

  it('follows the mode, and is gone once the admin is left', async () => {
    const change = device(false);
    const view = show();
    expect(metas()).toEqual([SURFACE.light]);
    await userEvent.click(radio('Dark'));
    expect(metas()).toEqual([SURFACE.dark]);
    await userEvent.click(radio('System'));
    change(true);
    expect(metas()).toEqual([SURFACE.dark]);
    change(false);
    expect(metas()).toEqual([SURFACE.light]);
    view.unmount();
    expect(metas()).toEqual([]);
  });

  it('comes before a colour the site already has, which is left as it was', () => {
    const site = document.createElement('meta');
    site.name = 'theme-color';
    site.content = 'rgb(7, 8, 9)';
    document.head.append(site);
    device(false);
    const view = show();
    expect(metas()).toEqual([SURFACE.light, 'rgb(7, 8, 9)']);
    view.unmount();
    expect(metas()).toEqual(['rgb(7, 8, 9)']);
    site.remove();
  });
});

describe('the shop page inside a preview', () => {
  afterEach(() => {
    path.current = '/admin';
  });

  it('wears nothing of the admin look, so dark mode cannot reach the shop', () => {
    device(true);
    path.current = '/admin/preview/products/abc/frame';
    show();
    expect(wrapper()).toBeNull();
    expect(document.querySelector('script')).toBeNull();
    expect(radio('Dark')).toBeTruthy();
  });

  it('leaves the band page, and every other screen, in it', () => {
    device(true);
    path.current = '/admin/preview/products/abc';
    show();
    expect(wrapper()!.getAttribute('data-admin-mode')).toBe('dark');
  });
});
