import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserSaves } from './browser';

afterEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
});

describe('what a browser gives the engine', () => {
  it('has a new UUID for each token, the connection, and timers that can be cancelled', () => {
    vi.useFakeTimers();
    const deps = browserSaves('asha');
    expect(deps.token()).toMatch(/^[0-9a-f-]{36}$/);
    expect(deps.token()).not.toBe(deps.token());
    expect(deps.online.get()).toBe(true);
    const run = vi.fn();
    deps.wait(10, run)();
    vi.advanceTimersByTime(20);
    expect(run).not.toHaveBeenCalled();
  });

  it('is told who signed in or out in another tab', () => {
    const deps = browserSaves('asha');
    const told = vi.fn();
    const leave = deps.identity.subscribe(told);
    window.localStorage.setItem('argiva.admin.person', 'ravi|1');
    window.dispatchEvent(new StorageEvent('storage', { key: 'argiva.admin.person' }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'another' }));
    expect(told).toHaveBeenCalledTimes(1);
    expect(deps.identity.get()).toBe('ravi');
    leave();
  });
});

describe('asking again who is signed in', () => {
  it('happens when the page comes back into use, and when this tab notes a change', () => {
    const told = vi.fn();
    const leave = browserSaves('asha').identity.subscribe(told);
    for (const name of ['pageshow', 'focus', 'argiva:person']) window.dispatchEvent(new Event(name));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(told).toHaveBeenCalledTimes(4);
    leave();
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(told).toHaveBeenCalledTimes(4);
  });
});
